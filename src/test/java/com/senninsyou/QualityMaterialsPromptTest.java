package com.senninsyou;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.openai.client.okhttp.OpenAIOkHttpClient;
import com.sun.net.httpserver.HttpServer;

// 品質管理AIに、下書きを書くときに渡した材料（本人の事実・伝えたい内容・取材メモ）と書き方の決まりを渡すことを確かめる。
// 下書きが材料にない実績や数字を足していないかを、品質管理AIが照らし合わせられるようにするため。
// OpenAI の代わりに 127.0.0.1 の偽のサーバー（届いた指示文を記録する）、DB は偽物。本物の OpenAI と DB にはつながない。実行: mvn test
class QualityMaterialsPromptTest {

    private static final String MATERIALS = "===== 照らし合わせる材料（下書きを書くときに渡したもの） =====";
    private static final String RULES = "===== 書き方の決まり（本人のダメ出しやAIの指摘から残したもの） =====";
    private static final String ANSWER =
            "[SCORE]\n82\n[VERDICT]\n公開候補\n[STRENGTHS]\n・体験が具体的\n[IMPROVEMENTS]\n1. 手順に完了の基準を足す\n"
            + "[QUESTIONS]\n1. 日数は記録で確かめましたか\n[END]";

    private HttpServer server;
    private final List<String> prompts = new ArrayList<>();
    private final List<Object> ruleQueries = new ArrayList<>();
    private List<String> storedRules = List.of();
    private List<Map<String, String>> facts = List.of();
    private boolean rulesDown;

    @BeforeEach
    void start() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/responses", exchange -> {
            String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            prompts.add(new ObjectMapper().readTree(body).get("input").asText());
            byte[] bytes = message(ANSWER).getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @Test
    void 材料と決まりを指示文に入れて1回だけ呼び_採点の形は今までどおり() throws Exception {
        facts = List.of(Map.of("category", "経歴", "topic", "仕事", "fact", "訪問販売を経験した"));
        storedRules = List.of("数字と日付を同じ文に混ぜない");

        Object result = controller().writerQuality(request("診断ログは種類と状態だけを出す", "質問：失敗は何回？\n回答：数えていない"));

        assertEquals(1, prompts.size(), "AIは1回だけ呼ぶ");
        String prompt = prompts.get(0);
        assertTrue(prompt.startsWith("あなたはnote有料記事の品質管理AIです。"), prompt);
        assertTrue(prompt.contains(MATERIALS + "\n本人について記憶している事実：\n・[経歴] 仕事：訪問販売を経験した\n\n"
                + "伝えたい内容・根拠・体験：\n診断ログは種類と状態だけを出す\n\n"
                + "取材メモ：\n質問：失敗は何回？\n回答：数えていない\n"), prompt);
        assertTrue(prompt.contains("材料にないのに断定して書かれているものは、創作の疑いとして基準5で減点し"), prompt);
        assertTrue(prompt.contains(RULES + "\n次の決まりを守ってください。ただし、上の条件と食い違うときは、上の条件を優先してください。\n"
                + "・数字と日付を同じ文に混ぜない\n\n" + AIService.ANSWER_FORMAT_HEADING), prompt);
        assertTrue(prompt.indexOf("===== 評価対象 =====") < prompt.indexOf(MATERIALS));
        assertTrue(prompt.indexOf(MATERIALS) < prompt.indexOf("===== 評価基準 ====="));
        assertEquals("note記事", ruleQueries.get(1), "note記事と共通の決まりを読む");

        assertEquals(Map.of(
                "score", 82,
                "verdict", "公開候補",
                "strengths", "・体験が具体的",
                "improvements", "1. 手順に完了の基準を足す",
                "questions", "1. 日数は記録で確かめましたか"), result);
    }

    @Test
    void 材料がなくても採点し_なしと書いて照らし合わせられないことを伝える() throws Exception {
        Object result = controller().writerQuality(request(null, null));

        assertEquals(1, prompts.size());
        String prompt = prompts.get(0);
        assertTrue(prompt.contains(MATERIALS + "\n本人について記憶している事実：\n（なし）\n\n"
                + "伝えたい内容・根拠・体験：\n（なし）\n\n取材メモ：\n（なし）\n"), prompt);
        assertTrue(prompt.contains("材料が「（なし）」のときは、照らし合わせられなかったことを確認質問に書いてください。"), prompt);
        assertFalse(prompt.contains(RULES), "決まりがなければ決まりの節は足さない");
        assertEquals(82, ((Map<?, ?>) result).get("score"));
    }

    @Test
    void 決まりが読めなくても採点は止めず_決まりなしで1回だけ呼ぶ() throws Exception {
        rulesDown = true;
        PrintStream original = System.out;
        ByteArrayOutputStream captured = new ByteArrayOutputStream();
        Object result;
        try {
            System.setOut(new PrintStream(captured, true, StandardCharsets.UTF_8));
            result = controller().writerQuality(request("素材", ""));
        } finally {
            System.setOut(original);
        }
        assertEquals(1, prompts.size(), "やり直さない");
        assertFalse(prompts.get(0).contains(RULES));
        assertEquals(82, ((Map<?, ?>) result).get("score"));
        String out = captured.toString(StandardCharsets.UTF_8);
        assertTrue(out.contains("書き方の決まりを読めなかったため、決まりなしで下書きを作ります（対象：note記事）。"), out);
        assertFalse(out.contains("127.0.0.1:1"), "接続先を出さない");
    }

    @Test
    void 材料が長すぎるときはAIを呼ばずに断る() throws Exception {
        AIController controller = controller();
        assertThrows(IllegalArgumentException.class, () -> controller.writerQuality(request("あ".repeat(4001), "")));
        assertThrows(IllegalArgumentException.class, () -> controller.writerQuality(request("", "あ".repeat(6001))));
        assertEquals(0, prompts.size(), "AIは呼ばない");
        controller.writerQuality(request("あ".repeat(4000), "あ".repeat(6000)));
        assertEquals(1, prompts.size(), "上限ちょうどは受け付ける");
    }

    @Test
    void 指示文の返答形式の見出しは1つだけで_材料の中の文字は書式として扱わない() {
        String prompt = new AIService().buildWriterQualityPrompt(
                "テーマ", "読者", "500円", "題名", "無料", "有料", "販売",
                "100%の人が %s と書いた", "", "");
        assertEquals(1, prompt.split(AIService.ANSWER_FORMAT_HEADING, -1).length - 1);
        assertTrue(prompt.contains("伝えたい内容・根拠・体験：\n100%の人が %s と書いた\n"), prompt);
    }

    // ===== 道具 =====

    private static AIController.WriterQualityRequest request(String sourceNotes, String interviewNotes) {
        return new AIController.WriterQualityRequest(
                "診断ログ", "個人開発者", "500円", "AIアプリが本番で黙った日", "無料部分", "有料部分", "販売説明",
                sourceNotes, interviewNotes);
    }

    private AIController controller() throws Exception {
        AIController created = (AIController) unsafe().allocateInstance(AIController.class);
        AIService ai = new AIService();
        set(ai, "client", OpenAIOkHttpClient.builder().apiKey("test")
                .baseUrl("http://127.0.0.1:" + server.getAddress().getPort() + "/v1").maxRetries(0).build());
        set(created, "aiService", ai);
        set(created, "authorFactRepository", new AuthorFactRepository("", "", "") {
            @Override public List<Map<String, String>> getAllFacts() { return facts; }
        });
        set(created, "activityRepository", new AiActivityRepository("", "", "") {
            @Override public long start(String agent, String action) { return 1; }
            @Override public void finish(long id, String status, String detail) { }
        });
        set(created, "writingRuleRepository", new WritingRuleRepository(this::open));
        return created;
    }

    // 書き方の決まりの偽のDB。読んだSQLと条件の値を ruleQueries に残し、storedRules を返す。
    private Connection open() throws SQLException {
        if (rulesDown) {
            throw new SQLException("Connection to 127.0.0.1:1 refused");
        }
        return (Connection) Proxy.newProxyInstance(
                Connection.class.getClassLoader(), new Class<?>[] {Connection.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "prepareStatement" -> {
                        ruleQueries.add(args[0]);
                        yield statement();
                    }
                    case "close" -> null;
                    default -> throw new UnsupportedOperationException(method.getName());
                });
    }

    private PreparedStatement statement() {
        return (PreparedStatement) Proxy.newProxyInstance(
                PreparedStatement.class.getClassLoader(), new Class<?>[] {PreparedStatement.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "setString" -> {
                        ruleQueries.add(args[1]);
                        yield null;
                    }
                    case "executeQuery" -> resultSet(storedRules);
                    case "close" -> null;
                    default -> throw new UnsupportedOperationException(method.getName());
                });
    }

    private static ResultSet resultSet(List<String> rules) {
        int[] index = {-1};
        return (ResultSet) Proxy.newProxyInstance(
                ResultSet.class.getClassLoader(), new Class<?>[] {ResultSet.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "next" -> ++index[0] < rules.size();
                    case "getString" -> rules.get(index[0]);
                    case "close" -> null;
                    default -> throw new UnsupportedOperationException(method.getName());
                });
    }

    private static String message(String text) {
        return "{\"id\":\"resp_test\",\"object\":\"response\",\"created_at\":0,\"status\":\"completed\",\"model\":\"gpt-5.2\","
                + "\"output\":[{\"type\":\"message\",\"id\":\"msg_test\",\"status\":\"completed\",\"role\":\"assistant\","
                + "\"content\":[{\"type\":\"output_text\",\"text\":" + quote(text) + ",\"annotations\":[]}]}]}";
    }

    private static String quote(String text) {
        return "\"" + text.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n") + "\"";
    }

    private static void set(Object target, String name, Object value) throws Exception {
        Field field = target.getClass().getDeclaredField(name);
        field.setAccessible(true);
        field.set(target, value);
    }

    private static sun.misc.Unsafe unsafe() throws Exception {
        Field field = sun.misc.Unsafe.class.getDeclaredField("theUnsafe");
        field.setAccessible(true);
        return (sun.misc.Unsafe) field.get(null);
    }
}
