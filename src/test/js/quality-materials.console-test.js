// 「品質管理AIに下書きの材料を渡す」の模擬試験（ブラウザのコンソールで手動実行する）。
//
// 実行方法：
//   1. ローカルでアプリを起動し、Chrome で http://localhost:8080 を開く（本番では実行しない）。
//   2. 開発者ツールのコンソールに、このファイルの中身をすべて貼り付けて実行する。
//   3. 数秒で、試験ごとの「合格／不合格」が表で出る。終わったらページを再読み込みする。
//
// 直近の下書き・品質管理AI（/api/ai/writer/...）への通信を、このページの中だけで偽物に差し替える。
// OpenAI は呼ばれず、DB にも書き込まない。画面の下書き欄・取材の質問・ブラウザ内の下書きの保存は、試験の前の状態に戻してから終わる。
(async () => {
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const $ = id => document.getElementById(id);
    const log = [];
    const requests = [];

    const fieldIds = ["writer-theme", "writer-audience", "writer-price", "writer-source-notes", "writer-output-title",
        "writer-output-free", "writer-output-paid", "writer-output-sales"];
    const beforeFields = Object.fromEntries(fieldIds.map(id => [id, $(id).value]));
    const beforeInterview = collectInterviewAnswers();
    const beforeInterviewHidden = writerInterviewQuestions.hidden;
    let beforeStorage = null;
    try { beforeStorage = localStorage.getItem(WRITER_DRAFT_KEY); } catch (error) { /* 保存領域が使えない環境 */ }

    let latest = {};
    const realFetch = window.fetch.bind(window);
    window.fetch = async (input, init = {}) => {
        const path = new URL(typeof input === "string" ? input : input.url, location.href).pathname;
        if (!path.startsWith("/api/ai/")) return realFetch(input, init);
        const body = init.body ? JSON.parse(init.body) : null;
        requests.push({ path, method: init.method ?? "GET", body });
        log.push(`${init.method ?? "GET"} ${path}`);
        const json = (status, value) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
        if (path === "/api/ai/writer/jobs/latest") return json(200, latest);
        if (path === "/api/ai/writer/quality") return json(200, { score: 75, verdict: "改善後に公開", strengths: "", improvements: "", questions: "" });
        return json(500, { error: "この試験では使わない通信" });
    };

    const fill = values => { for (const [id, value] of Object.entries(values)) $(id).value = value; };
    const since = count => requests.slice(count);
    const qualityBody = count => since(count).find(r => r.path === "/api/ai/writer/quality")?.body;
    const results = [];
    const check = (name, ok, detail) => results.push({ 試験: name, 判定: ok ? "合格" : "不合格", 詳細: JSON.stringify(detail) });
    const job = {
        id: "30", status: "完了", theme: "診断ログ", audience: "個人開発者", price: "500円",
        title: "AIアプリが本番で黙った日", freeSection: "無料部分", paidSection: "有料部分", salesDescription: "販売説明"
    };
    const complete = {
        "writer-theme": "診断ログ", "writer-audience": "個人開発者", "writer-price": "500円",
        "writer-source-notes": "種類と状態だけを出す", "writer-output-title": "題名",
        "writer-output-free": "無料部分", "writer-output-paid": "有料部分", "writer-output-sales": "販売説明"
    };

    try {
        // Q1 会話から承認した品質管理AIは、直近の下書きの材料（伝えたい内容・取材メモ）も送る
        latest = { ...job, sourceNotes: "種類と状態だけを出す", interviewNotes: "質問：失敗は何回？\n回答：数えていない" };
        let count = requests.length;
        await runQualityAction();
        let body = qualityBody(count);
        check("Q1 会話からの採点は、直近の下書きの材料も送る",
            body?.sourceNotes === "種類と状態だけを出す" && body?.interviewNotes === "質問：失敗は何回？\n回答：数えていない"
                && body?.title === "AIアプリが本番で黙った日" && body?.salesDescription === "販売説明",
            { body });

        // Q2 材料のない古い下書きでも、空の材料で採点を頼む（止めない）
        latest = { ...job };
        count = requests.length;
        await runQualityAction();
        body = qualityBody(count);
        check("Q2 材料のない古い下書きは、空の材料で採点を頼む",
            body?.sourceNotes === "" && body?.interviewNotes === "" && body?.title === "AIアプリが本番で黙った日",
            { body });

        // Q3 画面のボタンからの採点は、画面の「伝えたい内容」と、答えた取材の質問だけを送る
        fill(complete);
        renderInterviewQuestions(["失敗は何回？", "使った道具は？"]);
        writerInterviewQuestions.querySelectorAll("textarea")[0].value = "数えていない";
        count = requests.length;
        $("writer-quality-check").click();
        await wait(200);
        body = qualityBody(count);
        check("Q3 ボタンからの採点は、画面の伝えたい内容と答えた取材だけを送る",
            body?.sourceNotes === "種類と状態だけを出す" && body?.interviewNotes === "質問：失敗は何回？\n回答：数えていない"
                && body?.title === "題名" && $("writer-quality-score").textContent === "75点 / 100点",
            { body, score: $("writer-quality-score").textContent });

        // Q4 伝えたい内容と取材が空でも、記事の必須項目がそろっていれば採点を頼む
        fill({ ...complete, "writer-source-notes": "" });
        renderInterviewQuestions([]);
        count = requests.length;
        $("writer-quality-check").click();
        await wait(200);
        body = qualityBody(count);
        check("Q4 材料が空でも、記事がそろっていれば採点を頼む",
            body?.sourceNotes === "" && body?.interviewNotes === "" && since(count).length === 1,
            { body, requests: since(count).length });

        // Q5 記事の必須項目が空なら、今までどおり送らない
        fill({ ...complete, "writer-output-paid": "" });
        count = requests.length;
        $("writer-quality-check").click();
        await wait(100);
        check("Q5 記事の必須項目が空なら送らない（今までどおり）",
            since(count).length === 0 && $("writer-status").textContent.includes("必須項目"),
            { requests: since(count), status: $("writer-status").textContent });
    } finally {
        window.fetch = realFetch;
        fill(beforeFields);
        renderInterviewQuestions(beforeInterview.map(item => item.question));
        writerInterviewQuestions.querySelectorAll("textarea").forEach((field, i) => { field.value = beforeInterview[i].answer; });
        writerInterviewQuestions.hidden = beforeInterviewHidden;
        try {
            if (beforeStorage === null) localStorage.removeItem(WRITER_DRAFT_KEY);
            else localStorage.setItem(WRITER_DRAFT_KEY, beforeStorage);
        } catch (error) { /* 保存領域が使えない環境 */ }
    }

    console.table(results);
    console.log(log.join("\n"));
    return results;
})();
