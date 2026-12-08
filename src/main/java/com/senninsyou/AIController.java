package com.senninsyou;

import java.net.URI;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import jakarta.annotation.PreDestroy;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/ai")
public class AIController {

    // [TITLES]を[TITLE]より先に置く。短い方から消すと[TITLES]が壊れる。
    private static final String[] WRITER_MARKERS = {
            "[TITLES]", "[TITLE]", "[FREE]", "[PAID]", "[SALES]", "[SNS]", "[REVIEW]",
            "[PRICE]", "[PLAN]", "[METRICS]", "[DEMAND]", "[ANGLE]", "[MATERIAL]",
            "[SCORE]", "[VERDICT]", "[STRENGTHS]", "[IMPROVEMENTS]", "[QUESTIONS]", "[END]"};

    private final AIService aiService = new AIService();
    private final TaskRepository repository;
    private final WriterJobRepository writerJobRepository;
    private final AuthorFactRepository authorFactRepository;
    private final WritingRuleRepository writingRuleRepository;
    private final AiActivityRepository activityRepository;
    private final PostDraftRepository postDraftRepository;
    private final ConversationRepository conversationRepository;
    // 同時に走らせない。無料枠のCPU時間とAPI費用を使いすぎないため。
    private final ExecutorService writerExecutor = Executors.newSingleThreadExecutor();
    private final RevenueContextService revenueContextService =
            new RevenueContextService();

    public AIController() {

        String databaseUrl = System.getenv("DATABASE_URL");

        if (databaseUrl == null) {
            throw new IllegalStateException("DATABASE_URLが設定されていません。");
        }

        URI dbUri = URI.create(databaseUrl);

        String userInfo = dbUri.getUserInfo();

        if (userInfo == null || !userInfo.contains(":")) {
            throw new IllegalStateException("DATABASE_URLの形式が正しくありません。");
        }

        String[] credentials = userInfo.split(":", 2);

        String user = credentials[0];
        String password = credentials[1];

        int port = dbUri.getPort();

        if (port == -1) {
            port = 5432;
        }

        String jdbcUrl =
                "jdbc:postgresql://" +
                dbUri.getHost() +
                ":" +
                port +
                dbUri.getPath() +
                "?sslmode=require";

        repository = new TaskRepository(jdbcUrl, user, password);
        writerJobRepository = new WriterJobRepository(jdbcUrl, user, password);
        authorFactRepository = new AuthorFactRepository(jdbcUrl, user, password);
        writingRuleRepository = new WritingRuleRepository(jdbcUrl, user, password);
        activityRepository = new AiActivityRepository(jdbcUrl, user, password);
        postDraftRepository = new PostDraftRepository(jdbcUrl, user, password);
        conversationRepository = new ConversationRepository(jdbcUrl, user, password);
    }

    @PreDestroy
    public void stopWriterExecutor() {
        writerExecutor.shutdown();
    }

    @PostMapping("/command")
    public String command(@RequestBody CommandRequest request) {

        String command = request.message() == null ? "" : request.message().trim();
        if (command.isBlank() || command.length() > 2000) {
            throw new IllegalArgumentException("命令は1〜2000文字で入力してください。");
        }
        String history = request.history() == null ? "" : request.history();
        if (history.length() > 12000) {
            history = history.substring(history.length() - 12000);
        }
        boolean propose = "propose".equals(request.mode()) && !history.isBlank();

        String taskStatus = repository.getAllTasksAsText();

        if (taskStatus.equals("データベース接続に失敗しています。")) {
            throw new CommandFailedException(HttpStatus.SERVICE_UNAVAILABLE, "DB_UNAVAILABLE",
                    "AI将軍を起動できません。データベース接続を確認してください。", null);
        }

        String revenueStatus = revenueContextService.buildContext();

        long activityId = activityRepository.start(
                "AI将軍", propose ? "タスク案をまとめる" : "相談に答える");

        String prompt =
                aiService.buildGeneralPrompt(
                        command, taskStatus, revenueStatus, history, propose,
                        buildProductionStatus());

        // 相談は話者つきの形（16項目）、タスク案の整理は今までの形（11項目）。どちらも呼び出しは1回だけ。
        String response =
                aiService.askGeneral(prompt, !propose);

        if (response == null || response.isBlank()) {
            activityRepository.finish(activityId, "失敗", "返答を受け取れませんでした");
            throw new CommandFailedException(HttpStatus.BAD_GATEWAY, "AI_NO_ANSWER",
                    "AI将軍から有効な返答を受け取れませんでした。", null);
        }

        ObjectNode result;
        try {
            int start = response.indexOf('{');
            int end = response.lastIndexOf('}');
            if (start < 0 || end <= start) {
                throw new IllegalArgumentException("JSONを見つけられませんでした。");
            }
            result = (ObjectNode) new ObjectMapper()
                    .readTree(response.substring(start, end + 1));
            // 相談の返答は、話者と発言・操作の組み合わせを確かめる。外れていたら補正せず失敗にする（作り直しの呼び出しもしない）。
            if (!propose) {
                checkSpeakers(result);
                result.put("nextTask", "");
                result.put("priority", "");
                result.put("assignedAgent", "");
            }
            applyAllowedAction(result);
        } catch (SpeakerMismatchException e) {
            // 状態は今までどおり「失敗」。理由は詳細欄で見分ける。
            activityRepository.finish(activityId, "失敗", "話者と発言の組み合わせが正しくありませんでした");
            throw new CommandFailedException(HttpStatus.BAD_GATEWAY, "AI_BAD_FORMAT", "AI将軍の返答形式が正しくありません。", e);
        } catch (Exception e) {
            activityRepository.finish(activityId, "失敗", "返答の形式が正しくありませんでした");
            throw new CommandFailedException(HttpStatus.BAD_GATEWAY, "AI_BAD_FORMAT", "AI将軍の返答形式が正しくありません。", e);
        }

        // 返答の検証が終わってから保存する（保存は返答形式の判定の外。保存の失敗を返答形式のエラーにしない）。
        saveConversation(command, result, propose);
        activityRepository.finish(activityId, "完了", "");
        return result.toString();
    }

    // 相談の返答に付ける、会話記録の保存の結果（SAVED・NOT_SAVED・UNKNOWN）。画面はこの値だけで案内を出す。
    static final String CONVERSATION_SAVE = "conversationSave";

    // 相談（/api/ai/command）の失敗。画面が JSON として読めるよう、失敗の状態と {error, errorCode} で返す。
    // 以前は失敗の文章を 200 のまま返していて、画面が JSON として読もうとして解析エラーになっていた。
    // 返答形式の失敗は今までどおり IllegalStateException の仲間として扱う。AIの呼び直しはしない。
    static class CommandFailedException extends IllegalStateException {
        private final HttpStatus status;
        private final String errorCode;

        CommandFailedException(HttpStatus status, String errorCode, String message, Throwable cause) {
            super(message, cause);
            this.status = status;
            this.errorCode = errorCode;
        }
    }

    @ExceptionHandler(CommandFailedException.class)
    ResponseEntity<Map<String, String>> commandFailed(CommandFailedException e) {
        Map<String, String> body = new LinkedHashMap<>();
        body.put("error", e.getMessage());
        body.put("errorCode", e.errorCode);
        return ResponseEntity.status(e.status).contentType(MediaType.APPLICATION_JSON).body(body);
    }

    // 会話記録の保存。失敗しても返答はそのまま返す。AIの呼び直しも、保存のやり直しもしない。
    // ・相談：利用者の発言と、AI将軍として実際に話した内容（話者つき）を、1つのトランザクションで2件まとめて保存する。
    //   保存の部品が返した実際の結果を conversationSave に入れる。結果が分からないとき（例外・値なし）は UNKNOWN。
    // ・タスク案の整理：今までどおり、AI将軍の要約1件だけ。今回は保存の結果を返さない（推測もしない）
    // AIの返答の文に同じ名前の項目があっても使わない（先に消し、相談のときだけ実際の結果で入れ直す）。
    private void saveConversation(String command, ObjectNode result, boolean propose) {
        result.remove(CONVERSATION_SAVE);
        if (propose) {
            try {
                conversationRepository.add("AI将軍", result.path("summary").asText(""));
            } catch (RuntimeException e) {
                System.out.println("会話の保存に失敗しました。");
            }
            return;
        }
        String spoken;
        try {
            spoken = spokenText(result);
        } catch (RuntimeException e) {
            // 保存を始める前なので、何も書いていない。
            System.out.println("会話の保存に失敗しました。");
            result.put(CONVERSATION_SAVE, ConversationRepository.ExchangeSave.NOT_SAVED.name());
            return;
        }
        ConversationRepository.ExchangeSave saved;
        try {
            saved = conversationRepository.addExchange(command, spoken);
        } catch (RuntimeException e) {
            // 保存の途中で何が起きたか分からないので、保存されなかったとは言い切らない。
            System.out.println("会話の保存に失敗しました。");
            saved = ConversationRepository.ExchangeSave.UNKNOWN;
        }
        result.put(CONVERSATION_SAVE, (saved == null ? ConversationRepository.ExchangeSave.UNKNOWN : saved).name());
    }

    // 話者と発言・操作の組み合わせ。speakerReason は補足なので、空でもここでは見ない。
    //   ハル：haruText あり、gakuText と clarifyQuestion は空
    //   ガク：gakuText あり、haruText と clarifyQuestion は空
    //   両方：haruText と gakuText あり、clarifyQuestion は空
    //   確認：clarifyQuestion あり、haruText・gakuText・操作（action など4つ）は空
    // summary が空のときも失敗にする。
    static void checkSpeakers(ObjectNode result) {
        String speaker = result.path("speaker").asText("");
        boolean haru = !result.path("haruText").asText("").isBlank();
        boolean gaku = !result.path("gakuText").asText("").isBlank();
        boolean clarify = !result.path("clarifyQuestion").asText("").isBlank();
        boolean action = !(result.path("action").asText("").isBlank()
                && result.path("actionLabel").asText("").isBlank()
                && result.path("actionTheme").asText("").isBlank()
                && result.path("actionAudience").asText("").isBlank());
        boolean ok = switch (speaker) {
            case "ハル" -> haru && !gaku && !clarify;
            case "ガク" -> gaku && !haru && !clarify;
            case "両方" -> haru && gaku && !clarify;
            case "確認" -> clarify && !haru && !gaku && !action;
            default -> false;
        };
        if (!ok || result.path("summary").asText("").isBlank()) {
            throw new SpeakerMismatchException();
        }
    }

    // 会話記録に残す本文。「ハル：…」「ガク：…」「AI将軍（確認）：…」の形で、話した順に並べる。
    static String spokenText(ObjectNode result) {
        String speaker = result.path("speaker").asText("");
        if ("確認".equals(speaker)) {
            return "AI将軍（確認）：" + result.path("clarifyQuestion").asText("");
        }
        StringBuilder text = new StringBuilder();
        if (!"ガク".equals(speaker)) text.append("ハル：").append(result.path("haruText").asText(""));
        if (!"ハル".equals(speaker)) {
            if (text.length() > 0) text.append("\n");
            text.append("ガク：").append(result.path("gakuText").asText(""));
        }
        return text.toString();
    }

    static class SpeakerMismatchException extends IllegalArgumentException {
        SpeakerMismatchException() {
            super("話者と発言の組み合わせが正しくありません。");
        }
    }

    // AI将軍が提案してよい操作はこの5つだけ。ほかの値は捨てる。
    private static final List<String> ALLOWED_ACTIONS =
            List.of("startWriting", "createPosts", "runResearch", "runQuality", "runMarketing");
    // テーマと読者が無いと始められない操作。
    private static final List<String> ACTIONS_NEEDING_THEME =
            List.of("startWriting", "runResearch");

    private void applyAllowedAction(ObjectNode result) {
        String action = result.path("action").asText("");
        if (!ALLOWED_ACTIONS.contains(action)) {
            result.put("action", "");
            result.put("actionLabel", "");
            result.put("actionTheme", "");
            result.put("actionAudience", "");
            return;
        }
        result.put("actionLabel", limit(result.path("actionLabel").asText(""), 200));
        result.put("actionTheme", limit(result.path("actionTheme").asText(""), 200));
        result.put("actionAudience", limit(result.path("actionAudience").asText(""), 300));

        if (ACTIONS_NEEDING_THEME.contains(action)
                && (result.get("actionTheme").asText().isBlank()
                    || result.get("actionAudience").asText().isBlank())) {
            result.put("action", "");
            result.put("actionLabel", "");
        }
    }

    private String limit(String value, int maxLength) {
        String cleaned = value == null ? "" : value.trim();
        return cleaned.length() > maxLength ? cleaned.substring(0, maxLength) : cleaned;
    }

    private String buildProductionStatus() {
        Map<String, String> latestJob = writerJobRepository.findLatestJob();
        String articleLine = latestJob.isEmpty()
                ? "記事の作成依頼はまだありません。"
                : "直近の記事：状態 " + latestJob.get("status")
                  + (latestJob.get("title").isBlank() ? "" : "／タイトル " + latestJob.get("title"))
                  + "\nこれまでに作成した記事はすべて動作確認用のテスト成果物であり、"
                  + "公開・販売の対象ではありません。記事の販売を提案しないでください。";

        long waiting = postDraftRepository.getDrafts().stream()
                .filter(draft -> "承認待ち".equals(draft.get("status")))
                .count();
        String postLine = "承認待ちの投稿案：" + waiting + "件";

        return articleLine + "\n" + postLine
                + "\n記憶している本人の事実：" + authorFactRepository.getAllFacts().size() + "件";
    }

    @PostMapping("/writer/research")
    public Map<String, String> writerResearch(@RequestBody InterviewRequest request) {
        String theme = cleanWriterInput(request.theme(), "テーマ", 200, true);
        String audience = cleanWriterInput(request.audience(), "想定読者", 300, true);
        String sourceNotes = cleanWriterInput(request.sourceNotes(), "伝えたい内容", 4000, false);

        long activityId = activityRepository.start("軍師AI", "需要と切り口を分析する");
        AIService.WriterAiResponse aiResponse = aiService.askWriter(
                aiService.buildResearchPrompt(theme, audience, sourceNotes));
        if (aiResponse.errorCode() != null) {
            activityRepository.finish(activityId, "失敗", aiResponse.errorCode());
            return writerError(aiResponse.errorCode());
        }
        String response = aiResponse.text();
        if (response == null || response.isBlank()) {
            activityRepository.finish(activityId, "失敗", "WAI-EMPTY");
            return writerError("WAI-EMPTY");
        }
        try {
            Map<String, String> result = new LinkedHashMap<>();
            result.put("demand", writerSection(response, "[DEMAND]", "[ANGLE]"));
            result.put("angle", writerSection(response, "[ANGLE]", "[MATERIAL]"));
            result.put("material", writerLastSection(response, "[MATERIAL]", "[END]"));
            for (String value : result.values()) {
                if (value == null || value.isBlank()) {
                    throw new IllegalArgumentException("必要な項目が不足しています。");
                }
            }
            activityRepository.finish(activityId, "完了", theme);
            return result;
        } catch (Exception e) {
            System.out.println("軍師AI診断: WAI-FORMAT");
            activityRepository.finish(activityId, "失敗", "WAI-FORMAT");
            return writerError("WAI-FORMAT");
        }
    }

    @PostMapping("/writer/interview")
    public Map<String, Object> writerInterview(@RequestBody InterviewRequest request) {
        String theme = cleanWriterInput(request.theme(), "テーマ", 200, true);
        String audience = cleanWriterInput(request.audience(), "想定読者", 300, true);
        String sourceNotes = cleanWriterInput(request.sourceNotes(), "伝えたい内容", 4000, false);

        long activityId = activityRepository.start("取材AI", "足りない事実を質問する");
        AIService.WriterAiResponse aiResponse = aiService.askWriter(
                aiService.buildInterviewPrompt(
                        theme, audience, sourceNotes, authorFactRepository.buildKnownFactsText()));
        if (aiResponse.errorCode() != null) {
            activityRepository.finish(activityId, "失敗", aiResponse.errorCode());
            return Map.of("errorCode", aiResponse.errorCode());
        }
        String text = aiResponse.text() == null ? "" : aiResponse.text();
        List<String> questions = parseInterviewQuestions(text);
        if (questions.isEmpty() && !text.contains("[NONE]")) {
            System.out.println("ライターAI診断: WAI-FORMAT（取材）");
            activityRepository.finish(activityId, "失敗", "WAI-FORMAT");
            return Map.of("errorCode", "WAI-FORMAT");
        }
        activityRepository.finish(activityId, "完了", questions.size() + "問");
        return Map.of("questions", questions);
    }

    private List<String> parseInterviewQuestions(String text) {
        List<String> questions = new ArrayList<>();
        if (text == null) {
            return questions;
        }
        for (String line : text.split("\n")) {
            String trimmed = line.trim();
            if (!trimmed.startsWith("[Q]")) {
                continue;
            }
            String question = trimmed.substring("[Q]".length()).trim();
            if (!question.isBlank()) {
                questions.add(question);
            }
            if (questions.size() == 3) {
                break;
            }
        }
        return questions;
    }

    @PostMapping("/writer/jobs")
    public Map<String, String> createWriterJob(@RequestBody WriterRequest request) {
        String theme = cleanWriterInput(request.theme(), "テーマ", 200, true);
        String audience = cleanWriterInput(request.audience(), "想定読者", 300, true);
        String sourceNotes = cleanWriterInput(request.sourceNotes(), "伝えたい内容", 4000, true);
        String price = cleanWriterInput(request.price(), "想定価格", 100, false);
        String interviewNotes = cleanWriterInput(request.interviewNotes(), "取材メモ", 6000, false);
        String jobPrice = price.isBlank() ? "未定" : price;

        long id = writerJobRepository.createJob(theme, audience, jobPrice, sourceNotes, interviewNotes);
        if (id < 0) {
            return writerError("WAI-DB");
        }
        writerExecutor.submit(
                () -> runWriterJob(id, theme, audience, sourceNotes, jobPrice, interviewNotes));
        return Map.of("id", String.valueOf(id), "status", "受付");
    }

    @GetMapping("/writer/jobs/latest")
    public Map<String, String> latestWriterJob() {
        return writerJobRepository.findLatestJob();
    }

    @GetMapping("/writer/jobs/{id}")
    public Map<String, String> writerJob(@PathVariable long id) {
        return writerJobRepository.findJob(id);
    }

    // 本人が画面で直した下書きを、完了した下書きとして新しく1件残す。AIは呼ばない。
    // 元の下書き（保存済みの記事）は書き換えない。品質管理AI・営業AIが対象にする「直近の下書き」は、この版になる。
    @PostMapping("/writer/jobs/edited")
    public Map<String, String> saveEditedWriterJob(@RequestBody EditedWriterRequest request) {
        Map<String, String> draft = new LinkedHashMap<>();
        draft.put("theme", cleanWriterInput(request.theme(), "テーマ", 200, true));
        draft.put("audience", cleanWriterInput(request.audience(), "想定読者", 300, true));
        String price = cleanWriterInput(request.price(), "想定価格", 100, false);
        draft.put("price", price.isBlank() ? "未定" : price);
        draft.put("sourceNotes", cleanWriterInput(request.sourceNotes(), "伝えたい内容", 4000, true));
        draft.put("interviewNotes", cleanWriterInput(request.interviewNotes(), "取材メモ", 6000, false));
        draft.put("title", cleanWriterInput(request.title(), "タイトル", 300, true));
        draft.put("freeSection", cleanWriterInput(request.freeSection(), "無料公開部分", 20000, true));
        draft.put("paidSection", cleanWriterInput(request.paidSection(), "有料部分", 50000, true));
        draft.put("salesDescription", cleanWriterInput(request.salesDescription(), "販売ページの説明", 10000, true));
        draft.put("snsPost", cleanWriterInput(request.snsPost(), "SNS投稿案", 10000, false));
        draft.put("reviewNotes", cleanWriterInput(request.reviewNotes(), "公開前の確認事項", 10000, false));

        long id = writerJobRepository.saveEditedDraft(draft);
        if (id < 0) {
            return writerError("WAI-DB");
        }
        return Map.of("id", String.valueOf(id), "status", "完了");
    }

    // ブラウザを閉じても執筆が続くよう、依頼を受け付けた後は裏で実行する。
    private void runWriterJob(
            long id,
            String theme,
            String audience,
            String sourceNotes,
            String price,
            String interviewNotes) {

        writerJobRepository.markWriting(id);
        long activityId = activityRepository.start("ライターAI", "記事の下書きを書く");
        Map<String, String> result =
                writeDraft(theme, audience, sourceNotes, price, interviewNotes);

        if (result.containsKey("errorCode")) {
            writerJobRepository.saveFailure(id, result.get("errorCode"));
            activityRepository.finish(activityId, "失敗", result.get("errorCode"));
        } else {
            writerJobRepository.saveResult(id, result);
            activityRepository.finish(activityId, "完了", theme);
        }
    }

    private Map<String, String> writeDraft(
            String theme,
            String audience,
            String sourceNotes,
            String price,
            String interviewNotes) {

        // 書き方の決まり（note記事と共通）を足す。読めなくても下書きは止めない。
        AIService.WriterAiResponse writerResponse = aiService.askWriter(
                AIService.withWritingRules(
                        aiService.buildWriterPrompt(
                                theme, audience, sourceNotes, price, interviewNotes,
                                authorFactRepository.buildKnownFactsText()),
                        writingRuleRepository.activeRulesTextOrEmpty("note記事")));
        if (writerResponse.errorCode() != null) {
            return writerError(writerResponse.errorCode());
        }
        String response = writerResponse.text();
        if (response == null || response.isBlank()) {
            return writerError("WAI-EMPTY");
        }
        try {
            Map<String, String> result = new LinkedHashMap<>();
            result.put("title", writerSection(response, "[TITLE]", "[FREE]"));
            result.put("freeSection", writerSection(response, "[FREE]", "[PAID]"));
            result.put("paidSection", writerSection(response, "[PAID]", "[SALES]"));
            result.put("salesDescription", writerSection(response, "[SALES]", "[SNS]"));
            result.put("snsPost", writerSection(response, "[SNS]", "[REVIEW]"));
            result.put("reviewNotes", writerLastSection(response, "[REVIEW]", "[END]"));
            for (String value : result.values()) {
                if (value == null || value.isBlank()) {
                    throw new IllegalArgumentException("必要な項目が不足しています。");
                }
            }
            return result;
        } catch (Exception e) {
            System.out.println("ライターAI診断: WAI-FORMAT");
            return writerError("WAI-FORMAT");
        }
    }

    @PostMapping("/writer/marketing")
    public Map<String, String> writerMarketing(@RequestBody MarketingRequest request) {
        String theme = cleanWriterInput(request.theme(), "テーマ", 200, true);
        String audience = cleanWriterInput(request.audience(), "想定読者", 300, true);
        String title = cleanWriterInput(request.title(), "タイトル", 300, true);
        String freeSection = cleanWriterInput(request.freeSection(), "無料部分", 4000, true);
        String paidSection = cleanWriterInput(request.paidSection(), "有料部分", 8000, false);
        String price = cleanWriterInput(request.price(), "想定価格", 100, false);
        if (price.isBlank()) price = "未定";
        if (paidSection.length() > 2000) {
            paidSection = paidSection.substring(0, 2000);
        }

        long activityId = activityRepository.start("営業AI", "販売戦略を作る");
        AIService.WriterAiResponse aiResponse = aiService.askWriter(
                aiService.buildMarketingPrompt(
                        theme, audience, price, title, freeSection, paidSection));
        if (aiResponse.errorCode() != null) {
            activityRepository.finish(activityId, "失敗", aiResponse.errorCode());
            return writerError(aiResponse.errorCode());
        }
        String response = aiResponse.text();
        if (response == null || response.isBlank()) {
            activityRepository.finish(activityId, "失敗", "WAI-EMPTY");
            return writerError("WAI-EMPTY");
        }
        try {
            Map<String, String> result = new LinkedHashMap<>();
            result.put("titleIdeas", writerSection(response, "[TITLES]", "[PRICE]"));
            result.put("priceAdvice", writerSection(response, "[PRICE]", "[PLAN]"));
            result.put("promotionPlan", writerSection(response, "[PLAN]", "[METRICS]"));
            result.put("metrics", writerLastSection(response, "[METRICS]", "[END]"));
            for (String value : result.values()) {
                if (value == null || value.isBlank()) {
                    throw new IllegalArgumentException("必要な項目が不足しています。");
                }
            }
            activityRepository.finish(activityId, "完了", title);
            return result;
        } catch (Exception e) {
            System.out.println("営業AI診断: WAI-FORMAT");
            activityRepository.finish(activityId, "失敗", "WAI-FORMAT");
            return writerError("WAI-FORMAT");
        }
    }

    @PostMapping("/writer/quality")
    public Object writerQuality(@RequestBody WriterQualityRequest request) {
        String theme = cleanWriterInput(request.theme(), "テーマ", 200, true);
        String audience = cleanWriterInput(request.audience(), "想定読者", 300, true);
        String price = cleanWriterInput(request.price(), "想定価格", 100, false);
        String title = cleanWriterInput(request.title(), "タイトル", 300, true);
        String freeSection = cleanWriterInput(request.freeSection(), "無料部分", 12000, true);
        String paidSection = cleanWriterInput(request.paidSection(), "有料部分", 20000, true);
        String salesDescription = cleanWriterInput(request.salesDescription(), "販売説明", 6000, true);
        // 下書きを書くときに渡した材料。下書きが事実どおりかを照らし合わせるために渡す（なくても採点はする）。
        String sourceNotes = cleanWriterInput(request.sourceNotes(), "伝えたい内容", 4000, false);
        String interviewNotes = cleanWriterInput(request.interviewNotes(), "取材メモ", 6000, false);
        if (price.isBlank()) price = "未定";

        long activityId = activityRepository.start("品質管理AI", "公開前の品質を採点する");
        // 書き方の決まり（note記事と共通）も、守られているかの確認に足す。読めなくても採点は止めない。
        AIService.WriterAiResponse response = aiService.askWriter(AIService.withWritingRules(
                aiService.buildWriterQualityPrompt(
                        theme, audience, price, title, freeSection, paidSection, salesDescription,
                        sourceNotes, interviewNotes, authorFactRepository.buildKnownFactsText()),
                writingRuleRepository.activeRulesTextOrEmpty("note記事")));
        if (response.errorCode() != null) {
            activityRepository.finish(activityId, "失敗", response.errorCode());
            return writerError(response.errorCode());
        }
        try {
            Map<String, Object> result = new LinkedHashMap<>();
            String scoreText = writerSection(response.text(), "[SCORE]", "[VERDICT]").replaceAll("[^0-9]", "");
            int score = Integer.parseInt(scoreText);
            if (score < 0 || score > 100) throw new IllegalArgumentException("点数が範囲外です。");
            result.put("score", score);
            result.put("verdict", writerSection(response.text(), "[VERDICT]", "[STRENGTHS]"));
            result.put("strengths", writerSection(response.text(), "[STRENGTHS]", "[IMPROVEMENTS]"));
            result.put("improvements", writerSection(response.text(), "[IMPROVEMENTS]", "[QUESTIONS]"));
            result.put("questions", writerLastSection(response.text(), "[QUESTIONS]", "[END]"));
            activityRepository.finish(activityId, "完了", score + "点");
            return result;
        } catch (Exception e) {
            System.out.println("品質管理AI診断: WAI-FORMAT");
            activityRepository.finish(activityId, "失敗", "WAI-FORMAT");
            return writerError("WAI-FORMAT");
        }
    }

    private Map<String, String> writerError(String errorCode) {
        return Map.of("errorCode", errorCode);
    }

    private String writerSection(String response, String startMarker, String endMarker) {
        int start = response.indexOf(startMarker);
        if (start < 0) {
            throw new IllegalArgumentException("必要な区切りが不足しています。");
        }
        int contentStart = start + startMarker.length();
        int end = response.indexOf(endMarker, contentStart);
        if (end < 0) {
            throw new IllegalArgumentException("必要な区切りが不足しています。");
        }
        return cleanWriterSection(response.substring(contentStart, end));
    }

    private String writerLastSection(String response, String startMarker, String optionalEndMarker) {
        int start = response.indexOf(startMarker);
        if (start < 0) {
            throw new IllegalArgumentException("必要な区切りが不足しています。");
        }
        int contentStart = start + startMarker.length();
        int end = response.indexOf(optionalEndMarker, contentStart);
        if (end < 0) end = response.length();
        return cleanWriterSection(response.substring(contentStart, end));
    }

    // AIが区切りを本文中にも書いてしまうことがあるため、残りを取り除く。
    private String cleanWriterSection(String section) {
        String cleaned = section;
        for (String marker : WRITER_MARKERS) {
            cleaned = cleaned.replace(marker, "");
        }
        return cleaned.replaceAll("\n{3,}", "\n\n").trim();
    }

    private String cleanWriterInput(String value, String label, int maxLength, boolean required) {
        String cleaned = value == null ? "" : value.trim();
        if (required && cleaned.isBlank()) {
            throw new IllegalArgumentException(label + "を入力してください。");
        }
        if (cleaned.length() > maxLength) {
            throw new IllegalArgumentException(label + "が長すぎます。");
        }
        return cleaned;
    }

    public record CommandRequest(String message, String history, String mode) {}
    public record InterviewRequest(String theme, String audience, String sourceNotes) {}
    public record MarketingRequest(
            String theme, String audience, String price,
            String title, String freeSection, String paidSection) {}
    public record WriterRequest(
            String theme, String audience, String sourceNotes, String price, String interviewNotes) {}
    public record EditedWriterRequest(
            String theme, String audience, String price, String sourceNotes, String interviewNotes,
            String title, String freeSection, String paidSection, String salesDescription,
            String snsPost, String reviewNotes) {}
    public record WriterQualityRequest(
            String theme, String audience, String price,
            String title, String freeSection, String paidSection, String salesDescription,
            String sourceNotes, String interviewNotes) {}
}
