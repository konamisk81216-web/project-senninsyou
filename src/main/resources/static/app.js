async function loadTasks() {
    const taskList = document.getElementById("task-list");

    try {
        const response = await fetch("/api/tasks");
        const tasks = await response.json();
        populateRevenueTaskOptions(tasks);

        const totalTasks = document.getElementById("total-tasks");
        const inProgressTasks = document.getElementById("in-progress-tasks");
        const completedTasks = document.getElementById("completed-tasks");
        const notStartedTasks = document.getElementById("not-started-tasks");

        const inProgressCount = tasks.filter(task => task.status === "進行中").length;
        const completedCount = tasks.filter(task => task.status === "完了").length;
        const notStartedCount = tasks.filter(task => task.status === "未着手").length;

        totalTasks.textContent = tasks.length;
        inProgressTasks.textContent = inProgressCount;
        completedTasks.textContent = completedCount;
        notStartedTasks.textContent = notStartedCount;

        if (!tasks || tasks.length === 0) {
            renderEmptyState(taskList, "⚔️", "タスクはありません", "AI将軍の提案から最初のタスクを登録できます。");
            return;
        }

        taskList.innerHTML = "";

        tasks.forEach(task => {
            const taskCard = document.createElement("div");
            taskCard.className = `task-card priority-${priorityClass(task.priority)}`;

            const title = document.createElement("h3");
            title.textContent = task.taskName;

            const priority = document.createElement("span");
            priority.className = `priority-badge priority-${priorityClass(task.priority)}`;
            priority.textContent = `優先度 ${task.priority}`;

            const assignedAgent = document.createElement("p");
            assignedAgent.textContent = `担当：${task.assignedAgent ?? "未設定"}`;

            const status = document.createElement("p");
            status.textContent = `状態：${task.status}`;

            taskCard.append(title, priority, assignedAgent, status);

            const actions = document.createElement("div");
            actions.className = "task-actions";

            const editButton = document.createElement("button");
            editButton.className = "edit-button secondary-button";
            editButton.type = "button";
            editButton.textContent = "✎ 編集";
            editButton.addEventListener("click", () => {
                if (taskCard.querySelector(".task-edit-form")) return;
                const form = document.createElement("form");
                form.className = "task-edit-form";
                const nameLabel = document.createElement("label");
                nameLabel.textContent = "タスク名";
                const nameInput = document.createElement("input");
                nameInput.required = true;
                nameInput.maxLength = 200;
                nameInput.value = task.taskName;
                nameLabel.appendChild(nameInput);

                const priorityLabel = document.createElement("label");
                priorityLabel.textContent = "優先度";
                const prioritySelect = document.createElement("select");
                for (const value of ["高", "中", "低"]) {
                    const option = document.createElement("option");
                    option.value = value;
                    option.textContent = value;
                    prioritySelect.appendChild(option);
                }
                prioritySelect.value = task.priority;
                priorityLabel.appendChild(prioritySelect);

                const agentLabel = document.createElement("label");
                agentLabel.textContent = "担当";
                const agentInput = document.createElement("input");
                agentInput.maxLength = 100;
                agentInput.value = task.assignedAgent ?? "";
                agentLabel.appendChild(agentInput);

                const formActions = document.createElement("div");
                formActions.className = "task-actions";
                const saveButton = document.createElement("button");
                saveButton.type = "submit";
                saveButton.textContent = "変更を保存";
                const cancelButton = document.createElement("button");
                cancelButton.type = "button";
                cancelButton.className = "secondary-button";
                cancelButton.textContent = "キャンセル";
                cancelButton.addEventListener("click", () => form.remove());
                formActions.append(saveButton, cancelButton);
                form.append(nameLabel, priorityLabel, agentLabel, formActions);
                form.addEventListener("submit", async event => {
                    event.preventDefault();
                    saveButton.disabled = true;
                    try {
                        await updateTask(task.id, {
                            taskName: nameInput.value.trim(),
                            priority: prioritySelect.value,
                            assignedAgent: agentInput.value.trim()
                        });
                        await loadTasks();
                    } catch (error) {
                        alert("タスクの変更を保存できませんでした。");
                        console.error(error);
                        saveButton.disabled = false;
                    }
                });
                taskCard.insertBefore(form, actions);
                nameInput.focus();
            });
            actions.appendChild(editButton);

            const nextStatus = getNextStatus(task.status);

            if (nextStatus !== null) {
                const statusButton = document.createElement("button");
                statusButton.className = "status-button";
                statusButton.textContent = nextStatus === "進行中"
                    ? "▶ 進行開始"
                    : "✅ 完了にする";

                statusButton.addEventListener("click", async () => {
                    statusButton.disabled = true;

                    try {
                        await updateTaskStatus(task.id, nextStatus);
                        await loadTasks();
                    } catch (error) {
                        alert("タスク状態の更新に失敗しました。");
                        console.error(error);
                        statusButton.disabled = false;
                    }
                });

                actions.appendChild(statusButton);
            }

            const deleteButton = document.createElement("button");
            deleteButton.className = "delete-button";
            deleteButton.textContent = "🗑 タスクを削除";

            deleteButton.addEventListener("click", async () => {
                const shouldDelete = window.confirm(
                    `タスク「${task.taskName}」を削除しますか？\nこの操作は元に戻せません。`
                );

                if (!shouldDelete) {
                    return;
                }

                deleteButton.disabled = true;

                try {
                    await deleteTask(task.id);
                    await loadTasks();
                } catch (error) {
                    alert("タスクの削除に失敗しました。");
                    console.error(error);
                    deleteButton.disabled = false;
                }
            });

            actions.appendChild(deleteButton);
            taskCard.appendChild(actions);
            taskList.appendChild(taskCard);
        });

    } catch (error) {
        taskList.innerHTML = "<p>タスクの取得に失敗しました。</p>";
        console.error(error);
    }
}

function priorityClass(priority) {
    if (priority === "高") return "high";
    if (priority === "低") return "low";
    return "medium";
}

function getNextStatus(currentStatus) {
    if (currentStatus === "未着手") {
        return "進行中";
    }

    if (currentStatus === "進行中") {
        return "完了";
    }

    return null;
}

async function updateTaskStatus(taskId, status) {
    const response = await fetch("/api/tasks/status", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            id: String(taskId),
            status
        })
    });

    if (!response.ok) {
        throw new Error(await response.text());
    }
}

async function updateTask(taskId, changes) {
    const response = await fetch(`/api/tasks/${taskId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changes)
    });
    if (!response.ok) throw new Error(await response.text());
}

async function deleteTask(taskId) {
    const response = await fetch(`/api/tasks/${taskId}`, {
        method: "DELETE"
    });

    if (!response.ok) {
        throw new Error(await response.text());
    }
}

function populateRevenueTaskOptions(tasks) {
    const taskSelect = document.getElementById("revenue-task");
    const selectedValue = taskSelect.value;

    taskSelect.replaceChildren();

    const emptyOption = document.createElement("option");
    emptyOption.value = "";
    emptyOption.textContent = "タスクと関連付けない";
    taskSelect.appendChild(emptyOption);

    tasks.forEach(task => {
        const option = document.createElement("option");
        option.value = task.id;
        option.textContent = task.taskName;
        taskSelect.appendChild(option);
    });

    taskSelect.value = selectedValue;
}

function formatYen(value) {
    return new Intl.NumberFormat("ja-JP", {
        style: "currency",
        currency: "JPY",
        maximumFractionDigits: 0
    }).format(value ?? 0);
}

function formatWorkTime(totalMinutes) {
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return hours > 0 ? `${hours}時間 ${minutes}分` : `${minutes}分`;
}

async function loadOpportunities() {
    const list = document.getElementById("opportunity-list");

    try {
        const response = await fetch("/api/opportunities");
        if (!response.ok) {
            throw new Error(await response.text());
        }
        renderOpportunities(await response.json());
    } catch (error) {
        list.textContent = "収益機会の取得に失敗しました。";
        console.error(error);
    }
}

function renderOpportunities(opportunities) {
    const list = document.getElementById("opportunity-list");
    list.replaceChildren();

    if (opportunities.length === 0) {
        renderEmptyState(list, "📡", "収益機会はありません", "上のフォームから最初の候補をレーダーへ登録しましょう。");
        return;
    }

    opportunities.forEach((opportunity, index) => {
        const card = document.createElement("article");
        card.className = `opportunity-card risk-${opportunity.riskLevel}`;

        const heading = document.createElement("div");
        heading.className = "opportunity-card-heading";
        const title = document.createElement("h4");
        title.textContent = `${index + 1}位　${opportunity.title}`;
        const type = document.createElement("span");
        type.textContent = opportunity.opportunityType;
        heading.append(title, type);

        const metrics = document.createElement("div");
        metrics.className = "opportunity-metrics";
        const hourly = opportunity.expectedRevenuePerHour == null
            ? "算出不可"
            : formatYen(opportunity.expectedRevenuePerHour);
        [
            ["想定収益", formatYen(opportunity.expectedRevenue)],
            ["必要時間", formatWorkTime(opportunity.estimatedMinutes)],
            ["想定時給", hourly],
            ["リスク", opportunity.riskLevel],
            ["比較スコア", opportunity.comparisonScore.toLocaleString("ja-JP")]
        ].forEach(([label, value]) => {
            const metric = document.createElement("div");
            const labelElement = document.createElement("span");
            const valueElement = document.createElement("strong");
            labelElement.textContent = label;
            valueElement.textContent = value;
            metric.append(labelElement, valueElement);
            metrics.appendChild(metric);
        });

        if (opportunity.notes) {
            const notes = document.createElement("p");
            notes.className = "opportunity-notes";
            notes.textContent = opportunity.notes;
            card.append(heading, metrics, notes);
        } else {
            card.append(heading, metrics);
        }

        if (opportunity.linkedTaskId != null) {
            const trace = document.createElement("div");
            trace.className = "opportunity-trace";

            const traceTitle = document.createElement("h5");
            traceTitle.textContent = "🔗 タスク・実績トレーサビリティ";
            const taskState = document.createElement("p");
            // 収益記録の件数で、実績の出し方を決める（件数を0件に置き換えない）。
            // ・正しい件数が0：実売上・実利益は「未記録」、想定との差は「算出不可」（0円にしない）。
            // ・正しい件数が1以上：実績を出す。合計が0円でも0円（正しい実績）を出す。
            // ・件数が欠けている・null・不正な値：「取得できません」。0件とは出さず、想定との差も「算出不可」。
            const recordCount = opportunity.revenueRecordCount;
            const countKnown = Number.isInteger(recordCount) && recordCount >= 0;
            const recorded = countKnown && recordCount > 0;
            const countText = countKnown ? `${recordCount}件` : "取得できません";
            taskState.textContent = `関連タスク：${opportunity.linkedTaskName}（${opportunity.linkedTaskStatus}）／収益記録 ${countText}`;
            const recordedYen = value => (value == null ? "取得できません" : formatYen(value));
            const actualText = value => (!countKnown ? "取得できません" : recorded ? recordedYen(value) : "未記録");

            const traceMetrics = document.createElement("div");
            traceMetrics.className = "opportunity-trace-metrics";
            [
                ["想定収益", formatYen(opportunity.expectedRevenue)],
                ["実売上", actualText(opportunity.actualRevenue)],
                ["実利益", actualText(opportunity.actualProfit)],
                ["想定との差", recorded && opportunity.revenueVariance != null ? formatSignedYen(opportunity.revenueVariance) : "算出不可"]
            ].forEach(([label, value]) => {
                const metric = document.createElement("div");
                const labelElement = document.createElement("span");
                const valueElement = document.createElement("strong");
                labelElement.textContent = label;
                valueElement.textContent = value;
                metric.append(labelElement, valueElement);
                traceMetrics.appendChild(metric);
            });

            trace.append(traceTitle, taskState, traceMetrics);
            card.appendChild(trace);
        }

        const actions = document.createElement("div");
        actions.className = "opportunity-actions";
        const statusSelect = document.createElement("select");
        ["未評価", "調査中", "有望", "保留", "却下"].forEach(status => {
            const option = document.createElement("option");
            option.value = status;
            option.textContent = status;
            option.selected = status === opportunity.status;
            statusSelect.appendChild(option);
        });
        statusSelect.addEventListener("change", async () => {
            await updateOpportunityStatus(opportunity.id, statusSelect.value);
            await loadOpportunities();
        });
        actions.appendChild(statusSelect);

        if (opportunity.status === "有望" && opportunity.linkedTaskId == null) {
            const taskButton = document.createElement("button");
            taskButton.type = "button";
            taskButton.textContent = "⚔ タスクとして登録";
            taskButton.addEventListener("click", () => createTaskFromOpportunity(opportunity, taskButton));
            actions.appendChild(taskButton);
        }

        // L-1：全部の機会に出す（任務がない機会でも、サーバーが「任務未登録」として根拠を返す）。結果はこのカードの中だけに出す。
        // 結果欄は「タスク・実績トレーサビリティ」（opportunity-trace）とは別の欄なので、そのクラスは使わない。
        // 待機状態と返答は機会IDごとに持ち、一覧を描き直したら今のカードへ反映する（data-opportunity-id で探す）。
        const nextMoveOutput = document.createElement("div");
        nextMoveOutput.className = "opportunity-next-move";
        nextMoveOutput.dataset.opportunityId = String(opportunity.id);
        nextMoveOutput.hidden = true;
        const nextMoveButton = document.createElement("button");
        nextMoveButton.type = "button";
        nextMoveButton.className = "next-move-button";
        nextMoveButton.dataset.opportunityId = String(opportunity.id);
        nextMoveButton.textContent = "🧭 将軍に次の一手を聞く";
        nextMoveButton.addEventListener("click", () => askNextMove(opportunity.id));
        actions.appendChild(nextMoveButton);

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "delete-button";
        deleteButton.textContent = "削除";
        deleteButton.addEventListener("click", async () => {
            if (!window.confirm(`収益機会「${opportunity.title}」を削除しますか？`)) {
                return;
            }
            const response = await fetch(`/api/opportunities/${opportunity.id}`, { method: "DELETE" });
            if (!response.ok) {
                alert("収益機会の削除に失敗しました。");
                return;
            }
            await loadOpportunities();
        });
        actions.appendChild(deleteButton);
        card.appendChild(actions);
        card.appendChild(nextMoveOutput);
        list.appendChild(card);
        showNextMoveState(opportunity.id);
    });
}

// L-1：選んだ収益機会の根拠から、AI将軍が次の一手を提案する。提案だけで、AI社員は実行しない（承認カードも作らない）。
// ・同じ機会への送信は、返答が届くまで1回だけ（連打しても送らない）。自動で送り直さない。
// ・根拠（金額・件数・未記録の区別）は、サーバーが確定した文字をそのまま出す。AIの文から数字は拾わない。
// ・提案は、サーバーが status "OK" で返したときだけ出す。失敗のときは案内だけを出す。
// ・AIの文やメモは、すべて文字として出す（タグとしては扱わない）。
// ・待機状態と返答は、カードの要素ではなく機会IDごとに持つ。返答待ちの間に一覧を描き直しても、
//   返答は描き直したあとの今のカードに出す（古いカードには書かない）。描き直しで送り直すことはしない。
const NEXT_MOVE_NOTICE = "提案だけです。AI社員は実行していません。";
const NEXT_MOVE_WAITING = { message: "AI将軍が根拠を確かめています…", notice: NEXT_MOVE_NOTICE };
const nextMoveStates = new Map();   // 機会ID（文字）→ { pending: 返答待ちか, view: 結果欄に出す内容 }

function nextMoveElements(id) {
    const list = document.getElementById("opportunity-list");
    const key = CSS.escape(String(id));
    return {
        button: list.querySelector(`.next-move-button[data-opportunity-id="${key}"]`),
        output: list.querySelector(`.opportunity-next-move[data-opportunity-id="${key}"]`)
    };
}

// 機会IDの状態を、今の一覧にあるそのカードへ反映する（カードがなければ何もしない）。
function showNextMoveState(id) {
    const state = nextMoveStates.get(String(id));
    const { button, output } = nextMoveElements(id);
    if (!button || !output) return;
    button.disabled = state?.pending === true;
    if (state?.view) {
        renderNextMove(output, state.view);
    } else {
        output.replaceChildren();
        output.hidden = true;
    }
}

async function askNextMove(id) {
    const key = String(id);
    if (nextMoveStates.get(key)?.pending) return;
    nextMoveStates.set(key, { pending: true, view: NEXT_MOVE_WAITING });
    showNextMoveState(id);
    let view;
    try {
        view = await requestNextMove(id);
    } finally {
        nextMoveStates.set(key, { pending: false, view: view ?? { message: "提案を受け取れませんでした。", notice: NEXT_MOVE_NOTICE } });
        showNextMoveState(id);
    }
}

// 1回だけ送り、結果欄に出す内容を返す。失敗のときは、サーバーの案内（と完了記録の注意書き）だけで、根拠と提案は入れない。
async function requestNextMove(id) {
    let result = null;
    let httpStatus = 0;
    try {
        const response = await fetch(`/api/opportunities/${id}/next-move`, { method: "POST" });
        httpStatus = response.status;
        try { result = await response.json(); } catch (error) { result = null; }
        if (result && response.ok && result.status === "OK") {
            return result;
        }
    } catch (error) {
        console.error(error);
        return { message: "通信に失敗しました。提案は表示していません。", notice: NEXT_MOVE_NOTICE };
    }
    return {
        message: typeof result?.message === "string" && result.message
            ? result.message : `提案を受け取れませんでした（${httpStatus}）。`,
        recordNote: typeof result?.recordNote === "string" ? result.recordNote : null,
        notice: NEXT_MOVE_NOTICE
    };
}

function renderNextMove(output, result) {
    output.replaceChildren();
    output.hidden = false;
    const title = document.createElement("h5");
    title.textContent = "🧭 将軍の次の一手";
    const notice = document.createElement("p");
    notice.className = "next-move-notice";
    notice.textContent = result.notice || NEXT_MOVE_NOTICE;
    const message = document.createElement("p");
    message.className = "next-move-message";
    message.textContent = result.message ?? "";
    output.append(title, notice, message);

    if (result.status === "OK" && Array.isArray(result.facts) && result.proposal) {
        const facts = document.createElement("div");
        facts.className = "opportunity-trace-metrics next-move-facts";
        result.facts.forEach(fact => {
            const metric = document.createElement("div");
            const label = document.createElement("span");
            const value = document.createElement("strong");
            label.textContent = String(fact.label ?? "");
            value.textContent = String(fact.value ?? "");
            metric.append(label, value);
            facts.appendChild(metric);
        });
        const move = document.createElement("p");
        move.className = "next-move-proposal";
        move.textContent = `次の一手：${result.proposal.nextMove}`;
        output.append(facts, move);
        (result.proposal.reasons ?? []).forEach(reason => {
            const line = document.createElement("p");
            line.className = "next-move-reason";
            line.textContent = `根拠：${reason.text}（${(reason.evidenceIds ?? []).join("、")}）`;
            output.appendChild(line);
        });
        if (result.proposal.missingInfo) {
            const missing = document.createElement("p");
            missing.className = "next-move-missing";
            missing.textContent = `足りない情報：${result.proposal.missingInfo}`;
            output.appendChild(missing);
        }
    }
    if (result.recordNote) {
        const note = document.createElement("p");
        note.className = "next-move-record-note";
        note.textContent = result.recordNote;
        output.appendChild(note);
    }
}

async function updateOpportunityStatus(id, status) {
    const response = await fetch(`/api/opportunities/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status })
    });
    if (!response.ok) {
        throw new Error(await response.text());
    }
}

async function createTaskFromOpportunity(opportunity, button) {
    if (!window.confirm(`「${opportunity.title}」をタスクとして登録しますか？`)) {
        return;
    }

    button.disabled = true;
    try {
        const response = await fetch(`/api/opportunities/${opportunity.id}/task`, {
            method: "POST"
        });
        if (!response.ok) {
            throw new Error(await response.text());
        }
        button.textContent = "✅ タスク登録済み";
        await Promise.all([loadTasks(), loadOpportunities()]);
    } catch (error) {
        alert("タスクの登録に失敗しました。");
        button.disabled = false;
        console.error(error);
    }
}

function formatSignedYen(value) {
    const number = Number(value ?? 0);
    const prefix = number > 0 ? "+" : "";
    return `${prefix}${formatYen(number)}`;
}

async function loadRevenueDashboard() {
    const revenueList = document.getElementById("revenue-list");
    let moneyShown = false;

    try {
        const [summaryResponse, recordsResponse, analysisResponse] = await Promise.all([
            fetch("/api/revenue/summary"),
            fetch("/api/revenue"),
            fetch("/api/revenue/task-analysis")
        ]);

        // 合計の数字は、記録一覧や分析の取得とは別に出す（合計だけ失敗したら「取得できません」）。
        renderMoney(summaryResponse.ok ? await summaryResponse.json() : null);
        moneyShown = true;

        if (!recordsResponse.ok || !analysisResponse.ok) {
            throw new Error("収益情報の取得に失敗しました。");
        }

        const records = await recordsResponse.json();
        const analyses = await analysisResponse.json();

        renderRevenueRecords(records);
        renderTaskRevenueAnalysis(analyses);
    } catch (error) {
        revenueList.textContent = "収益記録の取得に失敗しました。";
        // 通信そのものが失敗したときは、前の合計を出し続けない。
        if (!moneyShown) renderMoney(null);
        console.error(error);
    }
}

function formatPercent(value) {
    return value == null ? "算出不可" : `${Number(value).toLocaleString("ja-JP")}%`;
}

function renderTaskRevenueAnalysis(analyses) {
    const container = document.getElementById("task-revenue-analysis");
    container.replaceChildren();

    if (analyses.length === 0) {
        renderEmptyState(container, "📊", "分析データがありません", "タスクに関連付けた実績を記録すると、効率とROIを比較できます。");
        return;
    }

    analyses.forEach((analysis, index) => {
        const card = document.createElement("article");
        card.className = "task-analysis-card";

        const heading = document.createElement("div");
        heading.className = "task-analysis-card-heading";

        const title = document.createElement("h4");
        title.textContent = `${index + 1}位　${analysis.taskName}`;

        const count = document.createElement("span");
        count.textContent = `${analysis.recordCount}件の実績`;
        heading.append(title, count);

        const metrics = document.createElement("div");
        metrics.className = "task-analysis-metrics";

        const metricValues = [
            ["案件利益", formatYen(analysis.totalProfit)],
            ["作業時間", formatWorkTime(analysis.totalWorkMinutes)],
            ["1時間あたり案件利益", analysis.profitPerHour == null ? "算出不可" : formatYen(analysis.profitPerHour)],
            ["利益率", formatPercent(analysis.profitMarginPercent)],
            ["投資ROI", formatPercent(analysis.investmentRoiPercent)]
        ];

        metricValues.forEach(([label, value]) => {
            const metric = document.createElement("div");
            const labelElement = document.createElement("span");
            const valueElement = document.createElement("strong");
            labelElement.textContent = label;
            valueElement.textContent = value;
            metric.append(labelElement, valueElement);
            metrics.appendChild(metric);
        });

        card.append(heading, metrics);
        container.appendChild(card);
    });
}

function renderRevenueRecords(records) {
    const revenueList = document.getElementById("revenue-list");
    revenueList.replaceChildren();

    if (records.length === 0) {
        renderEmptyState(revenueList, "💰", "実績はまだありません", "最初の売上・経費・作業時間を記録しましょう。");
        return;
    }

    records.forEach(record => {
        const card = document.createElement("article");
        card.className = "revenue-record";

        const title = document.createElement("h4");
        title.textContent = record.description;

        const result = document.createElement("p");
        result.className = "revenue-result";
        result.textContent =
            `売上 ${formatYen(record.revenue)} − 直接経費 ${formatYen(record.expense)} = 案件利益 ${formatYen(record.profit)}`;

        const details = document.createElement("p");
        details.textContent =
            `${record.occurredOn}・作業 ${formatWorkTime(record.workMinutes)}`;

        card.append(title, result, details);

        if (record.notes) {
            const notes = document.createElement("p");
            notes.textContent = record.notes;
            card.appendChild(notes);
        }

        const deleteButton = document.createElement("button");
        deleteButton.className = "delete-button revenue-delete";
        deleteButton.type = "button";
        deleteButton.textContent = "記録を削除";

        deleteButton.addEventListener("click", async () => {
            if (!window.confirm(`収益記録「${record.description}」を削除しますか？`)) {
                return;
            }

            deleteButton.disabled = true;

            try {
                const response = await fetch(`/api/revenue/${record.id}`, {
                    method: "DELETE"
                });

                if (!response.ok) {
                    throw new Error(await response.text());
                }

                await Promise.all([
                    loadRevenueDashboard(),
                    loadOpportunities()
                ]);
            } catch (error) {
                alert("収益記録の削除に失敗しました。");
                console.error(error);
                deleteButton.disabled = false;
            }
        });

        card.appendChild(deleteButton);
        revenueList.appendChild(card);
    });
}

    loadTasks();
    loadOpportunities();
    loadRevenueDashboard();

    const conversation = [];

// 再読み込みしても続きから話せるよう、保存済みの会話を戻す。
async function restoreConversation() {
    try {
        const response = await fetch("/api/conversations");
        if (!response.ok) return;
        const messages = await response.json();
        if (messages.length === 0) return;

        const container = document.getElementById("ai-response");
        messages.forEach(item => {
            const speaker = item.role === "利用者" ? "あなた" : "AI将軍";
            appendConversationMessage(container, speaker, item.message);
            conversation.push({ role: item.role, text: item.message });
        });

        const last = messages.at(-1);
        if (last.role === "AI将軍") {
            setDemoSubtitle(null, last.message);
            document.getElementById("voice-read-button").hidden = false;
        }
        document.getElementById("continue-conversation-button").hidden = false;
        document.getElementById("command-status").textContent =
            "前回までの会話を表示しています。続きから相談できます。";
        document.getElementById("command-status").hidden = false;
    } catch (error) {
        console.error(error);
    }
}

restoreConversation();

// AI将軍の返答を待っている間は true。
let commandInFlight = false;

// 相談の会話記録の保存の結果を、会話欄（直前の会話）に知らせる。
// サーバーが返す保存の部品の実際の結果（conversationSave）だけを見る。AIの文章からは判断しない。
// SAVED だけを保存済みとし、NOT_SAVED 以外（UNKNOWN・欠落・知らない値）はすべて「確認できなかった」と出す。
// 知らせるだけで、AIの呼び直しや保存のやり直しはしない。
const CONVERSATION_SAVE_NOTICES = {
    NOT_SAVED: "返答は表示できましたが、会話履歴を保存できませんでした。",
    UNKNOWN: "返答は表示できましたが、会話履歴の保存結果を確認できませんでした。"
};

function showConversationSaveNotice(saveResult) {
    const notice = document.getElementById("conversation-save-notice");
    if (!notice) return;
    if (saveResult === "SAVED") {
        hideConversationSaveNotice();
        return;
    }
    notice.textContent = saveResult === "NOT_SAVED"
        ? CONVERSATION_SAVE_NOTICES.NOT_SAVED
        : CONVERSATION_SAVE_NOTICES.UNKNOWN;
    notice.dataset.saveResult = saveResult === "NOT_SAVED" ? "NOT_SAVED" : "UNKNOWN";
    notice.hidden = false;
}

function hideConversationSaveNotice() {
    const notice = document.getElementById("conversation-save-notice");
    if (!notice) return;
    notice.hidden = true;
    notice.textContent = "";
    delete notice.dataset.saveResult;
}

// 相談の失敗の応答から、記録用の説明を作る。本文は一度だけ読み、JSON でなくても解析エラーにしない。
async function commandErrorMessage(response) {
    const text = await response.text().catch(() => "");
    try {
        const body = JSON.parse(text);
        if (body && typeof body.error === "string") return `${body.error}（${body.errorCode ?? "HTTP " + response.status}）`;
    } catch (error) {
        // JSON でない失敗の応答（古いサーバー・途中の中継など）。下で状態と本文の先頭を残す。
    }
    return `HTTP ${response.status}${text ? "：" + text.slice(0, 200) : ""}`;
}

// 成功の応答を返答として読む。JSON の形でなければ、解析エラーのまま投げず、送信の失敗として扱える説明にする。
async function readCommandAnswer(response) {
    const text = await response.text();
    try {
        const data = JSON.parse(text);
        if (data && typeof data === "object" && !Array.isArray(data)) return data;
    } catch (error) {
        // 下で失敗にする。
    }
    throw new Error("AI将軍の返答をJSONとして読めませんでした：" + text.slice(0, 200));
}

async function sendCommand(mode = "discuss", options = {}) {
    // 返答を待っている間は、どの経路（音声・Enter・ボタン）からも次の送信を受け付けない。
    // 1つの発言が二重に送られ、AI将軍への依頼と会話記録が重複するのを防ぐ。
    if (commandInFlight) return;

    const input = document.getElementById("command-input");
    const command = mode === "propose"
        ? "これまで話した内容を踏まえ、登録前に確認するタスク案を1件まとめて。"
        : input.value.trim();

    if (command === "") {
        alert("相談したいことを入力してください。");
        return;
    }

    const commandButton = document.getElementById("command-button");
    const proposalButton = document.getElementById("propose-task-button");
    const status = document.getElementById("command-status");
    // 送信の結果（成功・失敗）。終わったときに知らせる（会話画面の入力欄が使う）。
    let sendSucceeded = false;
    commandInFlight = true;
    commandButton.disabled = true;
    proposalButton.disabled = true;
    voiceInputButton.disabled = true;
    commandButton.textContent = "考え中...";
    status.textContent = mode === "propose" ? "タスク案を整理しています..." : "新しい返答を作成中です。下は前回の会話です。";
    status.hidden = false;
    // 前の往復の保存の案内は、新しく送るときに消す（今回の結果だけを出す。送信に失敗したときも出さない）。
    hideConversationSaveNotice();
    setVoiceState("thinking", "AI将軍が考えています。");
    setDemoSubtitle(command, "考えています...");
    document.getElementById("ai-response").classList.add("is-thinking");
    try {
        const response = await fetch("/api/ai/command", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                message: command,
                history: conversation.slice(-8).map(item => `${item.role}: ${item.text}`).join("\n"),
                mode
            })
        });

        // 失敗はサーバーが失敗の状態と {error, errorCode} で返す。成功のときだけ、返答として読む。
        if (!response.ok) throw new Error(await commandErrorMessage(response));
        const data = await readCommandAnswer(response);

        const aiResponse = document.getElementById("ai-response");
        aiResponse.querySelectorAll(".ai-result").forEach(element => element.remove());
        if (mode !== "propose") {
            appendConversationMessage(aiResponse, "あなた", command);
        }
        // 相談の返答は、ハル・ガク・AI将軍（確認）の発言ごとに分けて表示し、続けて読む。
        // タスク案の整理と、話者の項目がない返答は、今までどおりAI将軍の1発言。
        const segments = mode === "propose" ? null : answerSegments(data);
        const answer = segments ? spokenBody(segments) : data.summary ?? "回答を受け取れませんでした。";
        if (segments) {
            // 判断の内訳は最後の発言にだけ付ける。
            segments.forEach((segment, index) => appendConversationMessage(aiResponse, segment.speaker, segment.text,
                index === segments.length - 1 ? data : null, mode));
        } else {
            appendConversationMessage(aiResponse, "AI将軍", answer, data, mode);
        }
        renderActionApproval(aiResponse, data);
        setDemoSubtitle(null, answer);
        // 返答を表示できた後に、会話記録の保存の結果を知らせる。タスク案の整理は今回の対象外（結果を推測しない）。
        if (mode !== "propose") showConversationSaveNotice(data.conversationSave);
        loadCommandCenter();
        // AIへ渡す会話の続きには、サーバーが保存したのと同じ本文（話者名つき）を使う。
        conversation.push({role: "利用者", text: command}, {role: "AI将軍", text: answer});
        lastSpeechGroup = segments;
        document.getElementById("voice-read-button").hidden = false;
        if (options.speak) {
            if (window.speechSynthesis) {
                speakAnswer(segments ?? answer);
            } else {
                voiceStatus.textContent = "返答は表示されましたが、このブラウザでは自動読み上げに対応していません。";
            }
        }
        proposalButton.hidden = false;
        document.getElementById("continue-conversation-button").hidden = false;

        const approveButton = mode === "propose" ? renderAiResponse(aiResponse, data) : null;

        if (approveButton) {
            approveButton.addEventListener("click", async () => {
                try {
                    const saveResponse = await fetch("/api/tasks", {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({
                            taskName: data.nextTask,
                            priority: data.priority,
                            assignedAgent: data.assignedAgent
                        })
                    });

                    if (!saveResponse.ok) {
                        throw new Error("タスク登録に失敗しました。");
                    }

                    approveButton.disabled = true;
                    approveButton.textContent = "✅ 登録済み";

                    await loadTasks();

                } catch (error) {
                    alert("タスクの登録に失敗しました。");
                    console.error(error);
                }
            });
        }

        if (mode !== "propose") input.value = "";
        sendSucceeded = true;

    } catch (error) {
        setVoiceState("error", "AI将軍の返答を取得できませんでした。もう一度試してください。");
        alert("AI将軍への送信に失敗しました。");
        console.error(error);
    } finally {
        commandInFlight = false;
        commandButton.disabled = false;
        proposalButton.disabled = false;
        voiceInputButton.disabled = !SpeechRecognitionClass;
        commandButton.textContent = "将軍と話す";
        status.hidden = true;
        document.getElementById("ai-response").classList.remove("is-thinking");
        // 読み上げが始まる場合は、その中で回答中へ切り替える。
        if (voiceOrb.dataset.voiceState === "thinking") setVoiceState("idle");
        // 送った発言と結果を知らせる。知らせるだけで、送り直しなどはしない。
        window.dispatchEvent(new CustomEvent("senninsyou:command-result", { detail: { ok: sendSucceeded, command, mode } }));
    }
}

const ACTION_DESCRIPTIONS = {
    startWriting: "ライターAIが記事の下書きを作ります。1〜2分かかり、AI利用料が発生します。",
    createPosts: "発信AIが投稿案を3本作ります。30秒ほどかかり、AI利用料が発生します。",
    runResearch: "軍師AIが読者の需要と差別化の切り口を調べます。1分ほどかかり、AI利用料が発生します。",
    runQuality: "品質管理AIが直近の記事を100点満点で採点します。30秒ほどかかり、AI利用料が発生します。",
    runMarketing: "営業AIが直近の記事の販売戦略を作ります。1分ほどかかり、AI利用料が発生します。"
};

const ACTION_AGENTS = {
    startWriting: "ライターAI",
    createPosts: "発信AI",
    runResearch: "軍師AI",
    runQuality: "品質管理AI",
    runMarketing: "営業AI"
};

// 承認した時点で担当は確定しているので、次の巡回を待たずに表示する。
// 今回の操作の記録を確かめられないときは、作業中と言わず「応答待ち」と出す。
function showDemoWorking(action, status = "作業中", doingText = "作業を始めました") {
    const box = document.getElementById("demo-agent");
    box.replaceChildren();
    const row = document.createElement("div");
    row.className = "demo-agent-row";
    row.dataset.agentStatus = status;
    const name = document.createElement("strong");
    name.textContent = ACTION_AGENTS[action];
    const doing = document.createElement("span");
    doing.textContent = doingText;
    const state = document.createElement("span");
    state.className = "demo-agent-state";
    state.textContent = status;
    row.append(name, doing, state);
    box.appendChild(row);
}

const ACTION_RUNNERS = {
    startWriting: runWritingAction,
    createPosts: runPostsAction,
    runResearch: runResearchAction,
    runQuality: runQualityAction,
    runMarketing: runMarketingAction
};

// 品質管理AIと営業AIは、直近で完成した記事を対象にする。
async function loadLatestDraft() {
    const response = await fetch("/api/ai/writer/jobs/latest");
    if (!response.ok) throw new Error(await response.text());
    const job = await response.json();
    if (!job.id || job.status !== "完了" || !job.title) {
        return null;
    }
    return job;
}

// AI将軍は提案するだけで、実行するのは承認を押したときだけ。
function renderActionApproval(container, data) {
    const action = data.action ?? "";
    if (!ACTION_DESCRIPTIONS[action]) return;

    const card = document.createElement("div");
    card.className = "action-approval";

    // ハル・ガクの助言と区別する。操作を提案するのは、話者に関係なくAI将軍。
    const heading = document.createElement("p");
    heading.className = "action-approval-heading";
    heading.textContent = "AI将軍の操作の提案（承認すると実行）";

    const title = document.createElement("strong");
    title.textContent = data.actionLabel || "この操作を実行しますか？";

    const detail = document.createElement("p");
    detail.textContent = ACTION_DESCRIPTIONS[action]
        + (action === "startWriting"
            ? `\nテーマ：${data.actionTheme}\n想定読者：${data.actionAudience}`
            : "");

    const status = document.createElement("p");
    status.className = "action-approval-status";

    const actions = document.createElement("div");
    actions.className = "action-approval-buttons";

    const run = document.createElement("button");
    run.type = "button";
    run.textContent = "実行する";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "secondary-button";
    cancel.textContent = "やめる";
    cancel.addEventListener("click", () => {
        card.remove();
        hideDemoApproval();
    });

    run.addEventListener("click", async () => {
        run.disabled = true;
        cancel.disabled = true;
        run.textContent = "実行中...";
        status.textContent = "AI社員が作業しています。実行ログで進み具合を確認できます。";
        setDemoSubtitle(null, "AI社員が作業しています。");
        demoRunningAction = action;
        // 承認した時点で見えていた最新の記録より新しいものだけを、今回の操作の記録とみなす。
        // 直前の取得に失敗していて基準がないときは、復旧後も今回の操作の記録を推定しない。
        demoRunningAfterId = latestActivityId;
        if (demoRunningAfterId === null) {
            showDemoWorking(action, AWAITING_UNCONFIRMED, "操作の応答を待っています");
            setAwaitingUnconfirmed(true);
        } else {
            showDemoWorking(action);
            setWorkInProgress(true);
        }
        try {
            const result = await ACTION_RUNNERS[action](data);
            status.textContent = result;
            setDemoSubtitle(null, result);
            hideDemoApproval();
            run.hidden = true;
            cancel.textContent = "閉じる";
            cancel.disabled = false;
        } catch (error) {
            status.textContent = "実行できませんでした。時間をおいて試してください。";
            setDemoSubtitle(null, "実行できませんでした。");
            console.error(error);
            run.disabled = false;
            cancel.disabled = false;
            run.textContent = "実行する";
            document.getElementById("demo-approve").disabled = false;
            document.getElementById("demo-decline").disabled = false;
            document.getElementById("demo-approval").classList.remove("is-approved");
            document.getElementById("demo-approval-text").textContent = ACTION_DESCRIPTIONS[action];
        }
        demoRunningAction = null;
        demoRunningAfterId = null;
        loadCommandCenter();
    });

    actions.append(run, cancel);
    card.append(heading, title, detail, actions, status);
    container.appendChild(card);
    // 執筆は、承認の対象（テーマ・想定読者）も渡す。会話画面の承認欄が表示する。実行するのはこの data の値。
    showDemoApproval(ACTION_DESCRIPTIONS[action], run, cancel,
        action === "startWriting" ? { theme: data.actionTheme ?? "", audience: data.actionAudience ?? "" } : null);
}

async function runWritingAction(data) {
    const response = await fetch("/api/ai/writer/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            theme: data.actionTheme,
            audience: data.actionAudience,
            price: "未定",
            sourceNotes: "記憶している事実をもとに書く。新しい体験や数字を創作しない。",
            interviewNotes: ""
        })
    });
    if (!response.ok) throw new Error(await response.text());
    const job = await response.json();
    if (job.errorCode) throw new Error(job.errorCode);
    watchWriterJob(job.id, Date.now());
    return "執筆を始めました。note販売の画面で進み具合と結果を確認できます。";
}

async function runResearchAction(data) {
    const response = await fetch("/api/ai/writer/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            theme: data.actionTheme,
            audience: data.actionAudience,
            sourceNotes: document.getElementById("writer-source-notes").value.trim()
        })
    });
    if (!response.ok) throw new Error(await response.text());
    const result = await response.json();
    if (result.errorCode) throw new Error(result.errorCode);

    document.getElementById("writer-output-demand").value = result.demand ?? "";
    document.getElementById("writer-output-angle").value = result.angle ?? "";
    document.getElementById("writer-research-result").hidden = false;
    document.getElementById("writer-theme").value = data.actionTheme;
    document.getElementById("writer-audience").value = data.actionAudience;
    saveWriterDraft();
    return "軍師AIが需要と切り口を出しました。note販売の画面で確認できます。「伝えたい内容」は書き換えていません。";
}

async function runQualityAction() {
    const draft = await loadLatestDraft();
    if (!draft) return "採点できる記事がありません。先に記事の下書きを作ってください。";

    const response = await fetch("/api/ai/writer/quality", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            theme: draft.theme,
            audience: draft.audience,
            price: draft.price,
            title: draft.title,
            freeSection: draft.freeSection,
            paidSection: draft.paidSection,
            salesDescription: draft.salesDescription,
            // 下書きを書くときに渡した材料。品質管理AIが、下書きが事実どおりかを照らし合わせる。
            sourceNotes: draft.sourceNotes ?? "",
            interviewNotes: draft.interviewNotes ?? ""
        })
    });
    if (!response.ok) throw new Error(await response.text());
    const result = await response.json();
    if (result.errorCode) throw new Error(result.errorCode);

    document.getElementById("writer-quality-score").textContent = `${result.score}点 / 100点`;
    document.getElementById("writer-quality-verdict").textContent = `判定：${result.verdict ?? ""}`;
    document.getElementById("writer-quality-strengths").textContent = result.strengths ?? "";
    document.getElementById("writer-quality-improvements").textContent = result.improvements ?? "";
    document.getElementById("writer-quality-questions").textContent = result.questions ?? "";
    document.getElementById("writer-quality-result").hidden = false;
    return `品質管理AIの判定は${result.score}点、${result.verdict}です。note販売の画面で詳細を確認できます。`;
}

async function runMarketingAction() {
    const draft = await loadLatestDraft();
    if (!draft) return "戦略を作れる記事がありません。先に記事の下書きを作ってください。";

    const response = await fetch("/api/ai/writer/marketing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            theme: draft.theme,
            audience: draft.audience,
            price: draft.price,
            title: draft.title,
            freeSection: draft.freeSection,
            paidSection: draft.paidSection
        })
    });
    if (!response.ok) throw new Error(await response.text());
    const result = await response.json();
    if (result.errorCode) throw new Error(result.errorCode);

    for (const [field, id] of Object.entries(marketingOutputIds)) {
        document.getElementById(id).value = result[field] ?? "";
    }
    document.getElementById("writer-marketing-result").hidden = false;
    saveWriterDraft();
    return "営業AIが販売戦略を作りました。note販売の画面で確認できます。";
}

async function runPostsAction() {
    const response = await fetch("/api/posts/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: "" })
    });
    if (!response.ok) throw new Error(await response.text());
    const result = await response.json();
    if (result.errorCode) throw new Error(result.errorCode);
    loadPosts();
    return `${result.status}。発信の画面で確認して、承認かコピーをしてください。`;
}

function appendConversationMessage(container, speaker, message, data, mode) {
    if (!container.querySelector(".conversation-message")) container.replaceChildren();
    const entry = document.createElement("article");
    entry.className = `conversation-message ${speaker === "あなた" ? "from-user" : "from-general"}`;
    // 話者ごとの色は style.css で付ける（ハル・ガク・AI将軍（確認））。
    entry.dataset.speaker = speaker;
    const label = document.createElement("strong");
    label.textContent = speaker;
    const text = document.createElement("p");
    text.textContent = message;
    entry.append(label, text);
    if (data && mode !== "propose") {
        const details = document.createElement("details");
        details.className = "conversation-insights";
        const summary = document.createElement("summary");
        summary.textContent = "判断の内訳を見る";
        const grid = document.createElement("div");
        grid.className = "conversation-insight-grid";
        grid.append(
            createInsightCard("💰", "収益分析", data.revenueInsight, "revenue"),
            createInsightCard("📊", "実績分析", data.performanceDecision, "analysis"),
            createInsightCard("🚀", "市場機会", data.marketOpportunity, "market"));
        details.append(summary, grid);
        entry.appendChild(details);
    }
    container.appendChild(entry);
}

const commandButton = document.getElementById("command-button");
const commandInput = document.getElementById("command-input");
const voiceInputButton = document.getElementById("voice-input-button");
const voiceReadButton = document.getElementById("voice-read-button");
const voiceStopButton = document.getElementById("voice-stop-button");
const voiceStatus = document.getElementById("voice-status");
const voiceOrb = document.getElementById("voice-orb");
const voiceStateLabel = document.getElementById("voice-state-label");
const voiceInterim = document.getElementById("voice-interim");
const voiceCancelSendButton = document.getElementById("voice-cancel-send");
const SpeechRecognitionClass = window.SpeechRecognition || window.webkitSpeechRecognition;
let voiceRecognition = null;
let voiceListening = false;
let voiceRecognized = false;
let voiceCanceled = false;
let voiceError = false;
let sendCountdownTimer = null;

const VOICE_STATE_LABELS = {
    idle: "待機中",
    listening: "聞き取り中",
    confirming: "確認中",
    sending: "送信中",
    thinking: "思考中",
    speaking: "読み上げ中",
    waiting: "次の発言を待っています",
    ended: "会話終了",
    error: "エラー",
    working: "AI社員作業中",
    "long-running": "長時間実行中・状態は要確認",
    awaiting: "操作の応答待ち・実行状態は未確認"
};
// 作業中の社員と、長時間実行中の社員が同時にいるとき。
const WORKING_WITH_LONG_RUNNING_LABEL = "AI社員作業中・長時間の作業は要確認";
// 承認した操作の記録を特定できないまま、別の長時間実行中の社員もいるとき。
const AWAITING_WITH_LONG_RUNNING_LABEL = "操作の応答待ち・長時間の作業は要確認";
// 承認した操作の記録を特定できない間、デモ欄の社員に出す状態。
const AWAITING_UNCONFIRMED = "応答待ち";

let currentVoiceState = "idle";
let workInProgress = false;
let longRunningUnits = false;
let awaitingUnconfirmed = false;

// 会話中はその状態を優先する。会話していない間は、作業中の社員がいれば作業中、
// 長時間実行中の社員だけなら「長時間実行中・状態は要確認」、どちらもいなければ待機中を出す。
// 長時間実行中は、まだ動いているのか中断したのか分からないので、作業中とも待機中とも言わない。
// 承認した操作の記録を特定できない間（実行ログが取れない・承認時に基準がない）は「操作の応答待ち・実行状態は未確認」。
// マイク横の小さなオーブは会話専用のまま。拍手検知などがその状態を見ているため。
function applyDisplayOrbs() {
    let state = currentVoiceState;
    let label = VOICE_STATE_LABELS[state] ?? state;
    if (currentVoiceState === "idle" && workInProgress) {
        state = "working";
        label = longRunningUnits ? WORKING_WITH_LONG_RUNNING_LABEL : VOICE_STATE_LABELS.working;
    } else if (currentVoiceState === "idle" && awaitingUnconfirmed) {
        state = "awaiting";
        label = longRunningUnits ? AWAITING_WITH_LONG_RUNNING_LABEL : VOICE_STATE_LABELS.awaiting;
    } else if (currentVoiceState === "idle" && longRunningUnits) {
        state = "long-running";
        label = VOICE_STATE_LABELS[state];
    }
    hudOrb.dataset.voiceState = state;
    hudOrbLabel.textContent = label;
    demoOrb.dataset.voiceState = state;
    document.getElementById("demo-state").textContent = label;
}

function setWorkInProgress(value) {
    if (workInProgress === value) return;
    workInProgress = value;
    applyDisplayOrbs();
}

function setLongRunningUnits(value) {
    if (longRunningUnits === value) return;
    longRunningUnits = value;
    applyDisplayOrbs();
}

function setAwaitingUnconfirmed(value) {
    if (awaitingUnconfirmed === value) return;
    awaitingUnconfirmed = value;
    applyDisplayOrbs();
}

function setVoiceState(state, message) {
    currentVoiceState = state;
    voiceOrb.dataset.voiceState = state;
    voiceStateLabel.textContent = VOICE_STATE_LABELS[state] ?? state;
    applyDisplayOrbs();
    if (message) voiceStatus.textContent = message;
    // 待機に戻ったら、話している間に預かったAI社員の報告を読み上げる。
    // 呼び出し元がマイクの状態などを変え終わってから判断するため、少しだけ後にする。
    if (state === "idle") setTimeout(speakPendingReports, 0);
}

function showInterim(text) {
    voiceInterim.hidden = !text;
    voiceInterim.textContent = text ? `「${text}」` : "";
}

function stopSendCountdown() {
    if (sendCountdownTimer) {
        clearInterval(sendCountdownTimer);
        sendCountdownTimer = null;
    }
    voiceCancelSendButton.hidden = true;
}

// 誤認識をそのまま送らないよう、送信前に取り消せる時間を置く。
function startSendCountdown() {
    stopSendCountdown();
    let remaining = 2;
    voiceCancelSendButton.hidden = false;
    const tick = () => {
        setVoiceState("confirming", `${remaining}秒後に将軍へ送ります。違っていれば取り消してください。`);
    };
    tick();
    sendCountdownTimer = setInterval(() => {
        remaining -= 1;
        if (remaining > 0) {
            tick();
            return;
        }
        stopSendCountdown();
        showInterim("");
        // この聞き取りの結果はここで使い切る。
        voiceRecognized = false;
        if (commandInFlight) return;
        setVoiceState("sending", "将軍へ送っています。");
        sendCommand("discuss", { speak: true });
    }, 1000);
}

voiceCancelSendButton.addEventListener("click", () => {
    stopSendCountdown();
    showInterim("");
    commandInput.value = "";
    setVoiceState("idle", "送信を取り消しました。もう一度話すか、文字で入力してください。");
});

if (!SpeechRecognitionClass) {
    voiceInputButton.disabled = true;
    voiceStatus.textContent = "このブラウザは声での入力に対応していません。文字入力は引き続き使えます。";
}
if (!window.speechSynthesis) {
    voiceReadButton.disabled = true;
}

function startListening() {
    if (!SpeechRecognitionClass) return;
    // 返答を待っている間は聞き取りを始めない（考え中に話した内容が続けて送られてしまうため）。
    if (commandInFlight) return;
    // 聞き取りを同時に2つ動かさない。前の聞き取りは止め、その通知は以後すべて無視する。
    const previous = voiceRecognition;
    voiceRecognition = null;
    if (previous) {
        try {
            previous.abort();
        } catch (error) {
            // すでに終わっている聞き取りは止める必要がない。
        }
        // 古い聞き取りの終了通知は無視するので、聞き取り中の表示はここで戻す。
        voiceListening = false;
    }
    // 読み上げたまま聞き取ると、読み上げの声を拾って将軍へ送ってしまう。先に止める。
    if (activeSpeech || window.speechSynthesis?.speaking || window.speechSynthesis?.pending) {
        cancelSpeech();
        voiceStopButton.hidden = true;
    }
    stopSendCountdown();
    showInterim("");
    voiceRecognized = false;
    voiceCanceled = false;
    voiceError = false;
    const recognition = new SpeechRecognitionClass();
    voiceRecognition = recognition;
    // 古い聞き取りからの通知か。古いものは画面にも送信にも使わない。
    const isCurrent = () => recognition === voiceRecognition;
    // 同じ聞き取りの終了通知が2回届いても、2回目は使わない。
    let ended = false;
    recognition.lang = "ja-JP";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.onstart = () => {
        if (!isCurrent()) return;
        voiceListening = true;
        updateMicIndicator();
        voiceInputButton.textContent = "■ 聞き取り停止";
        setVoiceState("listening", "聞き取り中です。マイクが動いています。停止すると送信しません。");
    };
    recognition.onresult = event => {
        if (!isCurrent() || ended) return;
        const results = Array.from(event.results);
        const interim = results
            .filter(result => !result.isFinal)
            .map(result => result[0].transcript)
            .join("").trim();
        const transcript = results
            .filter(result => result.isFinal)
            .map(result => result[0].transcript)
            .join(" ").trim();

        if (transcript) {
            commandInput.value = transcript.slice(0, 2000);
            voiceRecognized = true;
            showInterim(transcript);
        } else if (interim) {
            showInterim(interim);
        }
    };
    recognition.onerror = event => {
        if (!isCurrent()) return;
        voiceCanceled = true;
        voiceError = true;
        showInterim("");
        const denied = event.error === "not-allowed";
        setVoiceState("error", denied
            ? "マイクの利用が許可されませんでした。ブラウザの権限を確認してください。"
            : "音声を聞き取れませんでした。もう一度試すか、文字で入力してください。");
        // 権限が無い状態で再開し続けないよう、会話は終了する。
        if (voiceSessionActive) endVoiceSession(denied ? "マイクを使えないため会話を終了しました。" : null);
    };
    recognition.onend = () => {
        if (!isCurrent() || ended) return;
        ended = true;
        voiceListening = false;
        updateMicIndicator();
        voiceInputButton.textContent = "🎙️ 声で入力";
        clearTimeout(silenceTimer);
        if (voiceRecognized && !voiceCanceled) {
            startSendCountdown();
            return;
        }
        showInterim("");
        if (voiceCanceled && !voiceError) {
            setVoiceState("idle", "音声入力を停止しました。送信していません。");
            return;
        }
        if (voiceError) return;
        if (voiceSessionActive) {
            endVoiceSession("発言がなかったため、会話を終了しました。");
            return;
        }
        setVoiceState("idle", "音声が認識されませんでした。もう一度試してください。");
    };
    try {
        recognition.start();
    } catch (error) {
        setVoiceState("error", "音声入力を開始できませんでした。文字入力をお使いください。");
        if (voiceSessionActive) endVoiceSession(null);
    }
}

voiceInputButton.addEventListener("click", () => {
    if (!SpeechRecognitionClass) return;
    if (voiceListening) {
        voiceCanceled = true;
        voiceRecognition.stop();
        return;
    }
    startListening();
});

// 会話セッション。開始したときだけマイクが動き、無言なら自動で終わる。
const SILENCE_LIMIT_MS = 8000;
let voiceSessionActive = false;
let silenceTimer = null;

// 1回だけの聞き取りでもマイクは開くので、それも含めて表示する。
function updateMicIndicator() {
    const micOn = Boolean(handsFreeStream) || voiceSessionActive || voiceListening;
    micIndicator.hidden = !micOn;
    document.getElementById("demo-mic").hidden = !micOn;
    demoWave.hidden = !handsFreeStream;
}

function startVoiceSession() {
    if (!SpeechRecognitionClass) return;
    voiceSessionActive = true;
    voiceSessionButton.textContent = "■ 会話を終了";
    updateMicIndicator();
    setVoiceState("listening",
        "音声会話を始めました。読み上げのあと8秒だけ次の発言を待ちます。ブラウザによっては音声が認識サービスへ送られます。");
    startListening();
}

function endVoiceSession(message) {
    voiceSessionActive = false;
    clearTimeout(silenceTimer);
    voiceSessionButton.textContent = "💬 音声会話を開始";
    // 送信前の待ち時間に終了したら、その発言は送らない。
    // すでに送った発言（返答待ち）はサーバーで処理が進んでいるので、取り消したとは書かない。
    const pendingSend = Boolean(sendCountdownTimer);
    stopSendCountdown();
    showInterim("");
    if (pendingSend) commandInput.value = "";
    // 聞き取りはこの会話から切り離して止める。終了後に遅れて届いた通知（結果・終了）は、どれも送信に使わない。
    const recognition = voiceRecognition;
    voiceRecognition = null;
    voiceRecognized = false;
    if (recognition) {
        try {
            recognition.abort();
        } catch (error) {
            // すでに終わっている聞き取りは止める必要がない。
        }
    }
    voiceListening = false;
    voiceInputButton.textContent = "🎙️ 声で入力";
    updateMicIndicator();
    cancelSpeech();
    const notes = (pendingSend ? "聞き取った発言は送信していません。" : "")
        + (commandInFlight ? "送信済みの発言は取り消していません。返答が届くと画面に表示されます。" : "");
    setVoiceState("ended", (message ?? "会話を終了しました。マイクは停止しています。") + notes);
    setTimeout(() => {
        if (!voiceSessionActive) setVoiceState("idle");
    }, 2500);
}

const voiceSessionButton = document.getElementById("voice-session-toggle");
voiceSessionButton.addEventListener("click", () => {
    if (voiceSessionActive) {
        endVoiceSession(null);
        return;
    }
    // 返答を待っている間に会話を始めると、聞き取りが動かないまま会話中の表示になるため受け付けない。
    if (commandInFlight) {
        voiceStatus.textContent = "AI将軍の返答を待っています。返答のあとに会話を始めてください。";
        return;
    }
    startVoiceSession();
});

if (!SpeechRecognitionClass) {
    voiceSessionButton.disabled = true;
}

// 画面を離れたら必ずマイクを止める。再読み込み後に自動で再開はしない。
document.addEventListener("visibilitychange", () => {
    if (document.hidden && voiceSessionActive) {
        endVoiceSession("画面を離れたため、会話を終了しました。");
    }
});
window.addEventListener("pagehide", () => {
    if (voiceSessionActive) endVoiceSession(null);
    if (handsFreeStream) disableHandsFree();
});

// 拍手の検知は端末内で音の大きさを見るだけ。録音も送信もしない。
const handsFreeToggle = document.getElementById("hands-free-toggle");
const micIndicator = document.getElementById("mic-indicator");
const voiceWave = document.getElementById("voice-wave");
const CLAP_LEVEL = 0.18;
const CLAP_MIN_GAP_MS = 120;
const CLAP_MAX_GAP_MS = 900;

let handsFreeStream = null;
let handsFreeContext = null;
let handsFreeAnalyser = null;
let handsFreeFrame = null;
let lastClapAt = 0;
let lastTriggerAt = 0;

function playStartupSound() {
    if (!handsFreeContext) return;
    const oscillator = handsFreeContext.createOscillator();
    const gain = handsFreeContext.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(520, handsFreeContext.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(880, handsFreeContext.currentTime + 0.18);
    gain.gain.setValueAtTime(0.0001, handsFreeContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.25, handsFreeContext.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, handsFreeContext.currentTime + 0.35);
    oscillator.connect(gain).connect(handsFreeContext.destination);
    oscillator.start();
    oscillator.stop(handsFreeContext.currentTime + 0.36);
}

function drawWaveOn(target, samples, lineWidth) {
    const canvas = target.getContext("2d");
    const width = target.width;
    const height = target.height;
    canvas.clearRect(0, 0, width, height);
    canvas.strokeStyle = "#d4af37";
    canvas.lineWidth = lineWidth;
    canvas.beginPath();
    for (let index = 0; index < samples.length; index += 1) {
        const value = (samples[index] - 128) / 128;
        const x = (index / samples.length) * width;
        const y = height / 2 + value * (height / 2);
        if (index === 0) canvas.moveTo(x, y);
        else canvas.lineTo(x, y);
    }
    canvas.stroke();
}

function drawWave(samples) {
    drawWaveOn(voiceWave, samples, 2);
    if (!demoOverlay.hidden) drawWaveOn(demoWave, samples, 3);
}

function processAudioFrame(samples, now = Date.now()) {
    let sum = 0;
    for (const sample of samples) {
        const value = (sample - 128) / 128;
        sum += value * value;
    }
    const level = Math.sqrt(sum / samples.length);

    if (level <= CLAP_LEVEL || now - lastClapAt <= CLAP_MIN_GAP_MS) {
        return false;
    }
    const gap = now - lastClapAt;
    lastClapAt = now;

    const idle = voiceOrb.dataset.voiceState === "idle";
    if (gap >= CLAP_MAX_GAP_MS || !idle || now - lastTriggerAt <= 2500) {
        return false;
    }
    lastTriggerAt = now;
    playStartupSound();
    voiceOrb.classList.add("is-awakening");
    setTimeout(() => voiceOrb.classList.remove("is-awakening"), 600);
    voiceInputButton.click();
    return true;
}

// 描画に任せると、画面が非表示のときフレームが止まって検知できなくなる。
function watchMicrophone() {
    const samples = new Uint8Array(handsFreeAnalyser.fftSize);
    handsFreeFrame = setInterval(() => {
        handsFreeAnalyser.getByteTimeDomainData(samples);
        if (!document.hidden) drawWave(samples);
        processAudioFrame(samples);
    }, 40);
}

async function enableHandsFree() {
    try {
        handsFreeStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
        setVoiceState("error", "マイクを使えませんでした。ブラウザの権限を確認してください。");
        console.error(error);
        return;
    }
    handsFreeContext = new (window.AudioContext || window.webkitAudioContext)();
    handsFreeAnalyser = handsFreeContext.createAnalyser();
    handsFreeAnalyser.fftSize = 1024;
    handsFreeContext.createMediaStreamSource(handsFreeStream).connect(handsFreeAnalyser);

    updateMicIndicator();
    voiceWave.hidden = false;
    handsFreeToggle.textContent = "👏 拍手起動を止める";
    setVoiceState("idle", "拍手2回で聞き取りを始めます。音の大きさだけを端末内で見ており、録音も送信もしていません。");
    watchMicrophone();
}

function disableHandsFree() {
    clearInterval(handsFreeFrame);
    handsFreeStream?.getTracks().forEach(track => track.stop());
    handsFreeContext?.close();
    handsFreeStream = null;
    handsFreeContext = null;
    handsFreeAnalyser = null;
    updateMicIndicator();
    voiceWave.hidden = true;
    handsFreeToggle.textContent = "👏 拍手で起動する";
    setVoiceState("idle", "拍手起動を止めました。マイクは開放されています。");
}

if (!navigator.mediaDevices?.getUserMedia || !(window.AudioContext || window.webkitAudioContext)) {
    handsFreeToggle.disabled = true;
    handsFreeToggle.title = "このブラウザでは拍手起動を使えません。";
}

handsFreeToggle.addEventListener("click", () => {
    if (handsFreeStream) {
        disableHandsFree();
        return;
    }
    enableHandsFree();
});

// ===== ハル・ガクの発言 =====
// ハルとガクは別々のAIではなく、AI将軍の1回の返答の中の話者。返答の話者の項目から、話した順の発言に分ける。
// 話者の項目がない返答（タスク案の整理や、話者の導入前の形）は null で、今までどおりAI将軍の1発言として扱う。
function answerSegments(data) {
    const plan = {
        "ハル": [["ハル", data.haruText]],
        "ガク": [["ガク", data.gakuText]],
        "両方": [["ハル", data.haruText], ["ガク", data.gakuText]],
        "確認": [["AI将軍（確認）", data.clarifyQuestion]]
    }[data.speaker];
    const segments = (plan ?? [])
        .map(([speaker, text]) => ({ speaker, text: (text ?? "").trim() }))
        .filter(segment => segment.text);
    return segments.length > 0 ? segments : null;
}

// サーバーが会話記録に保存するのと同じ書き方（「ハル：…」改行「ガク：…」）。
function spokenBody(segments) {
    return segments.map(segment => `${segment.speaker}：${segment.text}`).join("\n");
}

// 「もう一度聞く」で読み直す、直前の返答の発言の並び。再読み込み後は無いので、保存した本文を1つの文として読む。
let lastSpeechGroup = null;

// ===== 話者ごとの声（この端末のブラウザ内にだけ保存する。サーバーには送らない） =====
// 使える声は端末ごとに違うので、端末ごとに選ぶ。選ぶまでは、ブラウザの標準の声で読む（声は分けない）。
const SPEAKER_VOICE_KEY = "senninsyou.speakerVoices";
const VOICE_SPEAKERS = { "ハル": "speaker-voice-haru", "ガク": "speaker-voice-gaku" };
const STORAGE_UNAVAILABLE_NOTE = "この端末のブラウザに保存できないため、選んだ声はこのページを開いている間だけ使います。";
// { ハル: { uri, name }, ガク: { uri, name } }。選んでいない話者は入れない。
let speakerVoices = {};
let speakerVoicesSessionOnly = false;

function loadSpeakerVoices() {
    speakerVoices = {};
    try {
        const saved = JSON.parse(localStorage.getItem(SPEAKER_VOICE_KEY) ?? "{}");
        for (const speaker of Object.keys(VOICE_SPEAKERS)) {
            const choice = saved?.[speaker];
            if (typeof choice?.uri === "string" && choice.uri) {
                speakerVoices[speaker] = { uri: choice.uri, name: String(choice.name ?? choice.uri) };
            }
        }
        speakerVoicesSessionOnly = false;
    } catch (error) {
        speakerVoicesSessionOnly = true;
    }
}

function saveSpeakerVoices() {
    try {
        localStorage.setItem(SPEAKER_VOICE_KEY, JSON.stringify(speakerVoices));
        speakerVoicesSessionOnly = false;
    } catch (error) {
        // 保存できなくても、選んだ声はこのページを開いている間は使う。読み上げや会話は止めない。
        speakerVoicesSessionOnly = true;
    }
}

// ネット経由の声は、読み上げる文章が外部の読み上げサービスへ送られる。利用者が自分で選んだときだけ使う。
function voiceOptionLabel(voice) {
    return voice.localService ? voice.name : `${voice.name}（ネット経由）`;
}

// 話者の声を決める。選んだ声が見つからないときは、ネット経由の声へは切り替えず、端末内の日本語の声で読む。
// 端末内の日本語の声もなければ、読み上げない（silent）。
function resolveSpeakerVoice(speaker) {
    const chosen = speaker ? speakerVoices[speaker] : null;
    if (!chosen) return { voice: null };
    const voices = window.speechSynthesis.getVoices();
    const found = voices.find(voice => voice.voiceURI === chosen.uri);
    if (found) return { voice: found };
    const local = voices.find(voice => voice.localService && /^ja/i.test(voice.lang));
    if (local) {
        return { voice: local, notice: `選んだ${speaker}の声（${chosen.name}）が見つかりません。端末内の声（${local.name}）で読みます。声を選び直してください。` };
    }
    return { silent: true, notice: `選んだ${speaker}の声（${chosen.name}）が見つかりません。端末内の日本語の声もないため、読み上げずに文字だけ表示しています。声を選び直してください。` };
}

// いま読み上げている発話グループ。止めるときは、ブラウザの通知を待たずにグループごと終わらせる。
// （ブラウザによって、止めた発言や後ろに並んでいた発言の通知が「終わった」で届くことがあり、それで聞き取りを再開しないため）
let activeSpeech = null;

function cancelSpeech() {
    const group = activeSpeech;
    activeSpeech = null;
    group?.interrupt();
    window.speechSynthesis?.cancel();
}

// 読み上げ。answer は1つの文か、発言の並び [{ speaker, text }]（ハル→ガクなど）。
// 発言の並びは1つのグループとして続けて読む。グループの最初から最後まで「読み上げ中」のままにし、
// 発言の間で待機に戻さない（AI社員の報告が割り込まない・聞き取りを再開しない）。止めるとグループ全体が止まる。
// 聞き取りの再開は、最後の発言が終わったときだけ。
// hooks（AI社員の報告用）：
//   started(): 読み上げが始まったとき。settled(reason): 終わった・止まった・始められなかったとき。どちらも1回だけ呼ぶ。
//   abandoned(): true の間は、この読み上げの通知をすべて無視する（待ちきれずに諦めたあと）。
//   lateStart(): 終わったあと・諦めたあとに、遅れて開始の通知が届いたとき。
//   failedMessage(): 読み上げに失敗したときに出す文。
function speakAnswer(answer, hooks = {}) {
    if (!window.speechSynthesis) return;
    const segments = (Array.isArray(answer) ? answer : [{ speaker: null, text: answer }])
        .filter(segment => segment?.text);
    if (segments.length === 0) return;
    cancelSpeech();
    const voices = segments.map(segment => resolveSpeakerVoice(segment.speaker));
    const notice = [...new Set(voices.map(choice => choice.notice).filter(Boolean))].join("");
    if (voices.some(choice => choice.silent)) {
        voiceStopButton.hidden = true;
        hooks.settled?.("no-voice");
        setVoiceState("idle", notice);
        return;
    }
    // 開始・終了の通知は1回目だけ使う。遅れて2回目が届いても、状態を戻したり報告を二重に処理したりしない。
    let begun = false;
    let finished = false;
    const group = {};
    const finish = reason => {
        if (finished || hooks.abandoned?.()) return false;
        finished = true;
        if (activeSpeech === group) activeSpeech = null;
        hooks.settled?.(reason);
        return true;
    };
    group.interrupt = () => finish("canceled");
    activeSpeech = group;
    const lastIndex = segments.length - 1;
    const utterances = segments.map((segment, index) => {
        const utterance = new SpeechSynthesisUtterance(segment.text);
        utterance.lang = "ja-JP";
        utterance.rate = 1;
        if (voices[index].voice) utterance.voice = voices[index].voice;
        utterance.onstart = () => {
            if (finished || hooks.abandoned?.()) {
                if (!begun) hooks.lateStart?.();
                return;
            }
            // 字幕・話者名・色を、いま読んでいる発言に合わせる。
            if (segment.speaker) setDemoSubtitle(null, segment.text, segment.speaker);
            if (begun) return;
            begun = true;
            // 読み上げが動いたので、始められずに止めていた報告の再試行も再開してよい。
            reportStartFailures = 0;
            voiceStopButton.hidden = false;
            setVoiceState("speaking", notice || (hooks.speakingMessage ?? "AI将軍の返答を読み上げています。"));
            hooks.started?.();
        };
        utterance.onend = () => {
            // 途中の発言が終わっても、次の発言へ続く。待機にも戻さず、聞き取りも始めない。
            if (index < lastIndex) return;
            if (!finish("end")) return;
            voiceStopButton.hidden = true;
            if (!voiceSessionActive) {
                setVoiceState("idle", "読み上げが終わりました。");
                return;
            }
            // 読み上げが終わってから聞き取りを再開する。先に開くと自分の声を拾う。
            setVoiceState("waiting", "次の発言を待っています。8秒間なければ会話を終了します。");
            silenceTimer = setTimeout(() => {
                if (voiceSessionActive && !voiceRecognized) {
                    endVoiceSession("発言がなかったため、会話を終了しました。");
                }
            }, SILENCE_LIMIT_MS);
            startListening();
        };
        utterance.onerror = event => {
            if (!finish(event.error)) return;
            if (event.error === "interrupted" || event.error === "canceled") return;
            // どれかの発言で失敗したら、グループを終える。後ろの発言は読まず、聞き取りも再開しない。画面の文は残す。
            window.speechSynthesis.cancel();
            voiceStopButton.hidden = true;
            setVoiceState("idle", hooks.failedMessage?.() ?? "読み上げに失敗しました。画面の返答を確認してください。");
        };
        return utterance;
    });
    // onstartの通知を待つと、その間だけ待機中に見えてしまうため先に切り替える。
    setVoiceState("speaking", notice || (hooks.speakingMessage ?? "AI将軍の返答を読み上げます。"));
    // まとめて並べる。止めたとき（cancel）に、後ろの発言もブラウザの順番待ちから消える。
    utterances.forEach(utterance => window.speechSynthesis.speak(utterance));
}

voiceReadButton.addEventListener("click", () => {
    speakAnswer(lastSpeechGroup ?? conversation.at(-1)?.text);
});

voiceStopButton.addEventListener("click", () => {
    cancelSpeech();
    voiceStopButton.hidden = true;
    setVoiceState("idle", "読み上げを停止しました。");
});

// 声の選択欄。端末で使える日本語の声を並べ、ネット経由の声には「（ネット経由）」と付ける。
const speakerVoiceNote = document.getElementById("speaker-voice-note");

function showSpeakerVoiceNote(message = "") {
    speakerVoiceNote.textContent = [message, speakerVoicesSessionOnly ? STORAGE_UNAVAILABLE_NOTE : ""]
        .filter(Boolean).join("");
}

function renderSpeakerVoiceOptions() {
    if (!window.speechSynthesis) return;
    const voices = window.speechSynthesis.getVoices().filter(voice => /^ja/i.test(voice.lang));
    const missing = [];
    for (const [speaker, id] of Object.entries(VOICE_SPEAKERS)) {
        const select = document.getElementById(id);
        const options = [new Option("ブラウザの標準の声", "")];
        voices.forEach(voice => options.push(new Option(voiceOptionLabel(voice), voice.voiceURI)));
        const chosen = speakerVoices[speaker];
        if (chosen && !voices.some(voice => voice.voiceURI === chosen.uri)) {
            options.push(new Option(`${chosen.name}（この端末では見つかりません）`, chosen.uri));
            missing.push(`${speaker}の声（${chosen.name}）`);
        }
        select.replaceChildren(...options);
        select.value = chosen?.uri ?? "";
    }
    showSpeakerVoiceNote(missing.length > 0
        ? `選んだ${missing.join("・")}が見つかりません。読み上げのときは端末内の声を使います。声を選び直してください。`
        : "");
}

for (const [speaker, id] of Object.entries(VOICE_SPEAKERS)) {
    const select = document.getElementById(id);
    select.addEventListener("change", () => {
        const voice = window.speechSynthesis?.getVoices().find(item => item.voiceURI === select.value);
        if (select.value && voice) {
            speakerVoices[speaker] = { uri: voice.voiceURI, name: voice.name };
        } else if (!select.value) {
            delete speakerVoices[speaker];
        }
        saveSpeakerVoices();
        renderSpeakerVoiceOptions();
    });
    document.getElementById(`${id}-test`).addEventListener("click", () => {
        // 会話の途中で試聴すると、会話の読み上げや聞き取りと重なるため、待機中だけ試せる。
        if (currentVoiceState !== "idle" || commandInFlight || voiceSessionActive) {
            showSpeakerVoiceNote("会話や読み上げの途中は試聴できません。終わってから試してください。");
            return;
        }
        speakAnswer([{ speaker, text: `${speaker}です。この声で読み上げます。` }]);
    });
}

if (window.speechSynthesis) {
    loadSpeakerVoices();
    renderSpeakerVoiceOptions();
    // 声の一覧は、ページを開いた直後には空のことがある。届いたら並べ直す。
    window.speechSynthesis.addEventListener?.("voiceschanged", renderSpeakerVoiceOptions);
} else {
    document.getElementById("speaker-voice-settings").hidden = true;
}

const revenueForm = document.getElementById("revenue-form");
const revenueDate = document.getElementById("revenue-date");
const opportunityForm = document.getElementById("opportunity-form");
const pageTitle = document.getElementById("page-title");
const navButtons = document.querySelectorAll(".nav-button");
const pagePanels = document.querySelectorAll("[data-page-panel]");

const pageTitles = {
    command: "ダッシュボード",
    tasks: "タスク管理",
    note: "note販売",
    opportunities: "機会発見レーダー",
    revenue: "収益・実績分析",
    posts: "発信",
    video: "動画制作・確認"
};

function showPage(page) {
    // 会話はダッシュボードに統合した。以前の「会話」画面への移動は、ダッシュボードの会話の欄へ案内する。
    const toTalk = page === "talk";
    if (toTalk) page = "command";
    navButtons.forEach(button => {
        const active = button.dataset.page === page;
        button.classList.toggle("active", active);
        if (active) {
            button.setAttribute("aria-current", "page");
        } else {
            button.removeAttribute("aria-current");
        }
    });

    pagePanels.forEach(panel => {
        panel.hidden = panel.dataset.pagePanel !== page;
    });

    pageTitle.textContent = pageTitles[page] ?? "ダッシュボード";
    if (page === "note") loadNoteWorkflow();
    if (toTalk) {
        document.getElementById("talk-panel").scrollIntoView({ block: "start", behavior: "smooth" });
    } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
    }
}

// 左上のロゴ：押すとホーム（最初に開く画面＝ダッシュボード）へ戻る。ページを読み込み直さないので、音声会話などは続く。
// Ctrl・Shift などを押しながらのクリックや中ボタンは、ブラウザの普段の動き（/ を新しいタブなどで開く）に任せる。
document.querySelector(".brand-home")?.addEventListener("click", event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    showPage("command");
});

const noteStageNames = ["企画", "制作", "公開", "販売", "実績"];
const noteNextActions = {
    "企画": "誰に何を売るかを決め、需要・競合・価格の仮説を確認する。",
    "制作": "記事の構成を作り、本文・画像・販売ページを仕上げる。",
    "公開": "内容と権利を確認してから、本人がnoteで公開する。",
    "販売": "告知経路を選び、SNSや導線を試し、反応を記録する。",
    "実績": "実際の売上・経費・作業時間を記録し、改善点を決める。"
};
const noteStageChecks = {
    "企画": ["対象読者と悩みを決めた", "記事の価値と価格を決めた", "競合との差を確認した"],
    "制作": ["記事本文を仕上げた", "画像と販売ページを整えた", "誤字・事実関係を確認した"],
    "公開": ["記事内容を最終確認した", "画像・引用・権利を確認した", "本人がnoteで公開し、URLを確認した"],
    "販売": ["SNS用の投稿文を用意した", "投稿内容を本人が確認した", "告知して反応を記録した"],
    "実績": ["売上と経費を記録した", "作業時間を記録した", "次の改善点を決めた"]
};
let noteWorkflowData = null;

async function loadNoteWorkflow() {
    const status = document.getElementById("note-task-status");
    status.textContent = "進行状況を読み込み中...";
    try {
        const responses = await Promise.all([
            fetch("/api/tasks"), fetch("/api/opportunities"), fetch("/api/revenue")
        ]);
        if (responses.some(response => !response.ok)) throw new Error("進行状況を取得できませんでした。");
        const [tasks, opportunities, records] = await Promise.all(responses.map(response => response.json()));
        if (!Array.isArray(tasks) || !Array.isArray(opportunities) || !Array.isArray(records)) {
            throw new Error("進行状況の形式が正しくありません。");
        }
        noteWorkflowData = { tasks, opportunities, records };
        const taskSelect = document.getElementById("note-task-select");
        const priorId = Number(taskSelect.value);
        taskSelect.replaceChildren();
        for (const task of tasks) {
            const option = document.createElement("option");
            option.value = task.id;
            option.textContent = task.taskName;
            taskSelect.appendChild(option);
        }
        const selected = tasks.find(task => task.id === priorId)
            ?? tasks.find(task => /note/i.test(task.taskName)) ?? tasks[0];
        if (!selected) {
            status.textContent = "タスクがありません。まずAI将軍と相談してnote販売のタスクを登録してください。";
            document.getElementById("note-stages").replaceChildren();
            document.getElementById("note-stage-checklist").replaceChildren();
            document.getElementById("note-next-text").textContent = "タスク登録後に進行段階を管理できます。";
            document.getElementById("note-stage-save").disabled = true;
            document.getElementById("note-stage-next").disabled = true;
            return;
        }
        taskSelect.value = String(selected.id);
        document.getElementById("note-stage-save").disabled = false;
        renderNoteWorkflow();
    } catch (error) {
        status.textContent = "進行状況を読み込めませんでした。DB更新が済んでいるか確認してください。";
        console.error(error);
    }
}

function renderNoteWorkflow() {
    if (!noteWorkflowData) return;
    const taskId = Number(document.getElementById("note-task-select").value);
    const task = noteWorkflowData.tasks.find(item => item.id === taskId);
    if (!task) return;
    const stage = noteStageNames.includes(task.noteStage) ? task.noteStage : "企画";
    const stageIndex = noteStageNames.indexOf(stage);
    document.getElementById("note-task-status").textContent =
        `状態：${task.status}　担当：${task.assignedAgent ?? "未設定"}`;
    const writerTheme = document.getElementById("writer-theme");
    if (!writerTheme.value.trim()) writerTheme.value = task.taskName;
    document.getElementById("note-stage-select").value = stage;
    const nextButton = document.getElementById("note-stage-next");
    const nextStage = noteStageNames[stageIndex + 1];
    nextButton.disabled = true;
    nextButton.textContent = nextStage
        ? `「${stage}」を完了して「${nextStage}」へ進む`
        : "最終段階です";
    document.getElementById("note-next-text").textContent = noteNextActions[stage];
    renderNoteStageChecklist(stage, Boolean(nextStage));
    const stages = document.getElementById("note-stages");
    stages.replaceChildren();
    noteStageNames.forEach((name, index) => {
        const item = document.createElement("div");
        item.className = `note-stage ${index === stageIndex ? "current" : index < stageIndex ? "passed" : "future"}`;
        item.textContent = `${index < stageIndex ? "✓ " : `${index + 1}. `}${name}${index === stageIndex ? "（現在）" : ""}`;
        stages.appendChild(item);
    });
    const opportunityList = document.getElementById("note-opportunity-list");
    opportunityList.replaceChildren();
    const linkedOpportunities = noteWorkflowData.opportunities.filter(item => item.linkedTaskId === taskId);
    if (linkedOpportunities.length === 0) opportunityList.textContent = "関連付けられた機会はまだありません。";
    for (const item of linkedOpportunities) {
        const row = document.createElement("p");
        row.textContent = `${item.title}／${item.status}／想定 ${formatYen(item.expectedRevenue)}`;
        opportunityList.appendChild(row);
    }
    const revenueList = document.getElementById("note-revenue-list");
    revenueList.replaceChildren();
    const linkedRecords = noteWorkflowData.records.filter(item => item.taskId === taskId);
    if (linkedRecords.length === 0) revenueList.textContent = "関連付けられた実績はまだありません。";
    for (const item of linkedRecords) {
        const row = document.createElement("p");
        row.textContent = `${item.description}／売上 ${formatYen(item.revenue)}／案件利益 ${formatYen(item.profit)}`;
        revenueList.appendChild(row);
    }
}

function renderNoteStageChecklist(stage, canAdvance) {
    const checklist = document.getElementById("note-stage-checklist");
    checklist.replaceChildren();
    const heading = document.createElement("h4");
    heading.textContent = canAdvance ? "完了前の確認" : "最終確認";
    checklist.appendChild(heading);
    for (const [index, text] of noteStageChecks[stage].entries()) {
        const label = document.createElement("label");
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.dataset.stageCheck = String(index);
        label.append(checkbox, document.createTextNode(text));
        checklist.appendChild(label);
    }
    if (!canAdvance) {
        const note = document.createElement("p");
        note.textContent = "この段階で販売結果を振り返ります。タスク完了や売上登録は自動では行いません。";
        checklist.appendChild(note);
    }
}

document.getElementById("note-stage-checklist").addEventListener("change", () => {
    const checks = [...document.querySelectorAll("#note-stage-checklist input[type='checkbox']")];
    const taskId = Number(document.getElementById("note-task-select").value);
    const task = noteWorkflowData?.tasks.find(item => item.id === taskId);
    const stage = noteStageNames.includes(task?.noteStage) ? task.noteStage : "企画";
    const hasNextStage = noteStageNames.indexOf(stage) < noteStageNames.length - 1;
    document.getElementById("note-stage-next").disabled = !hasNextStage || checks.some(check => !check.checked);
});

document.getElementById("note-task-select").addEventListener("change", () => {
    document.getElementById("note-stage-message").textContent = "";
    renderNoteWorkflow();
});
async function saveNoteStage(taskId, stage, successText) {
    const saveButton = document.getElementById("note-stage-save");
    const nextButton = document.getElementById("note-stage-next");
    const message = document.getElementById("note-stage-message");
    saveButton.disabled = true;
    nextButton.disabled = true;
    message.textContent = "保存中...";
    try {
        const response = await fetch(`/api/tasks/${taskId}/note-stage`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ noteStage: stage })
        });
        if (!response.ok) throw new Error(await response.text());
        const task = noteWorkflowData.tasks.find(item => item.id === taskId);
        if (task) task.noteStage = stage;
        renderNoteWorkflow();
        message.textContent = successText;
        window.setTimeout(() => {
            if (message.textContent === successText) message.textContent = "";
        }, 5000);
    } catch (error) {
        message.textContent = "保存できませんでした。もう一度試してください。";
        console.error(error);
    } finally {
        saveButton.disabled = false;
        renderNoteWorkflow();
    }
}

document.getElementById("note-stage-save").addEventListener("click", () => {
    const taskId = Number(document.getElementById("note-task-select").value);
    const stage = document.getElementById("note-stage-select").value;
    saveNoteStage(taskId, stage, "進行段階を修正しました。");
});

document.getElementById("note-stage-next").addEventListener("click", () => {
    const taskId = Number(document.getElementById("note-task-select").value);
    const task = noteWorkflowData?.tasks.find(item => item.id === taskId);
    if (!task) return;
    const stage = noteStageNames.includes(task.noteStage) ? task.noteStage : "企画";
    const nextStage = noteStageNames[noteStageNames.indexOf(stage) + 1];
    if (!nextStage) return;
    const confirmed = window.confirm(`「${stage}」の作業は完了しましたか？\nOKを押すと「${nextStage}」へ進みます。\n公開・SNS投稿・売上登録は自動では行いません。`);
    if (!confirmed) return;
    saveNoteStage(taskId, nextStage, `「${stage}」を完了し、「${nextStage}」へ進みました。`);
});

const WRITER_DRAFT_KEY = "senninsyou-writer-draft";
const writerOutputIds = {
    title: "writer-output-title",
    freeSection: "writer-output-free",
    paidSection: "writer-output-paid",
    salesDescription: "writer-output-sales",
    snsPost: "writer-output-sns",
    reviewNotes: "writer-output-review"
};
const marketingOutputIds = {
    titleIdeas: "writer-output-titles",
    priceAdvice: "writer-output-price",
    promotionPlan: "writer-output-plan",
    metrics: "writer-output-metrics"
};
const researchOutputIds = {
    demand: "writer-output-demand",
    angle: "writer-output-angle"
};
const writerInputIds = {
    theme: "writer-theme",
    audience: "writer-audience",
    price: "writer-price",
    sourceNotes: "writer-source-notes"
};
const writerSavedIds = { ...writerInputIds, ...writerOutputIds, ...marketingOutputIds, ...researchOutputIds };

const writerInterviewQuestions = document.getElementById("writer-interview-questions");

function renderInterviewQuestions(questions) {
    writerInterviewQuestions.replaceChildren();
    questions.forEach(question => {
        const label = document.createElement("label");
        label.textContent = question;
        const answer = document.createElement("textarea");
        answer.rows = 3;
        answer.maxLength = 1000;
        answer.dataset.interviewQuestion = question;
        answer.addEventListener("input", saveWriterDraft);
        label.appendChild(answer);
        writerInterviewQuestions.appendChild(label);
    });
    writerInterviewQuestions.hidden = questions.length === 0;
}

function collectInterviewAnswers() {
    return [...writerInterviewQuestions.querySelectorAll("textarea")]
        .map(field => ({ question: field.dataset.interviewQuestion, answer: field.value }));
}

function buildInterviewNotes() {
    return collectInterviewAnswers()
        .filter(item => item.answer.trim())
        .map(item => `質問：${item.question}\n回答：${item.answer.trim()}`)
        .join("\n\n");
}

function saveWriterDraft() {
    const draft = { savedAt: new Date().toISOString(), interview: collectInterviewAnswers() };
    for (const [field, id] of Object.entries(writerSavedIds)) {
        draft[field] = document.getElementById(id).value;
    }
    try {
        localStorage.setItem(WRITER_DRAFT_KEY, JSON.stringify(draft));
    } catch (error) {
        console.error(error);
    }
}

function restoreWriterDraft() {
    let draft = null;
    try {
        draft = JSON.parse(localStorage.getItem(WRITER_DRAFT_KEY) ?? "null");
    } catch (error) {
        return;
    }
    if (!draft) return;
    if (Array.isArray(draft.interview) && draft.interview.length > 0) {
        renderInterviewQuestions(draft.interview.map(item => item.question));
        [...writerInterviewQuestions.querySelectorAll("textarea")].forEach((field, index) => {
            field.value = draft.interview[index].answer ?? "";
        });
        document.getElementById("writer-interview-remember").hidden = false;
    }
    for (const [field, id] of Object.entries(writerSavedIds)) {
        document.getElementById(id).value = draft[field] ?? "";
    }
    const hasSection = ids => Object.keys(ids).some(field => (draft[field] ?? "").trim());
    document.getElementById("writer-result").hidden = !hasSection(writerOutputIds);
    document.getElementById("writer-marketing-result").hidden = !hasSection(marketingOutputIds);
    document.getElementById("writer-research-result").hidden = !hasSection(researchOutputIds);
    if (hasSection(writerOutputIds)) {
        document.getElementById("writer-status").textContent =
            `前回の下書きを表示しています（${new Date(draft.savedAt).toLocaleString("ja-JP")}）。`;
    }
}

Object.values(writerSavedIds).forEach(id => {
    document.getElementById(id).addEventListener("input", saveWriterDraft);
});
restoreWriterDraft();

const hudOrb = document.getElementById("hud-orb");
const hudOrbLabel = document.getElementById("hud-orb-label");
const demoOverlay = document.getElementById("demo-overlay");
const demoOrb = document.getElementById("demo-orb");
const demoWave = document.getElementById("demo-wave");
let hudTimer = null;

// 撮影用の大きな表示。数字も字幕も、実際のデータだけを出す。
// aiSpeaker は読み上げている発言の話者（ハル・ガク・AI将軍（確認））。それ以外の文（報告・状況など）は空。
// 会話画面（talk-visual.js）は、この話者を字幕の名前と色に写す。
function setDemoSubtitle(userLine, aiLine, aiSpeaker = "") {
    if (userLine !== null) document.getElementById("demo-user-line").textContent = userLine;
    if (aiLine !== null) {
        const line = document.getElementById("demo-ai-line");
        line.textContent = aiLine;
        line.dataset.speaker = aiSpeaker;
    }
}

// HUDが5秒ごとに取得したデータをそのまま使う。デモのために追加で取得しない。
let demoRunningAction = null;
// 承認した時点で見えていた最新の記録の id。同じ社員の古い記録を、今回の操作の記録と取り違えないために使う。
// 承認したときに実行ログが取れていなければ null で、そのあいだは今回の操作の記録を特定しない。
let demoRunningAfterId = null;
let latestActivityId = null;

function renderDemoAgents(agents, activities) {
    const agentBox = document.getElementById("demo-agent");
    // 実行ログが取れなかったときは基準を無効にする。古い基準のまま承認すると、
    // 取れていなかった承認前の記録を、今回の操作の記録と取り違えてしまうため。
    latestActivityId = activities === null
        ? null
        : activities.reduce((max, activity) => Math.max(max, Number(activity.id)), 0);
    // 状態が取れないときは、承認した操作があれば「応答待ち・実行状態は未確認」と出し、なければ「取得できません」。
    if (agents === null) {
        setWorkInProgress(false);
        setLongRunningUnits(false);
        setAwaitingUnconfirmed(demoRunningAction !== null);
        if (demoRunningAction) {
            showDemoWorking(demoRunningAction, AWAITING_UNCONFIRMED, "操作の応答を待っています");
        } else {
            agentBox.textContent = UNAVAILABLE;
        }
        return;
    }

    const working = agents.filter(agent => agent.status === "作業中");
    // AI将軍の作業中は会話の返答待ちで、オーブは「考え中」で表している。
    // 返答後の巡回までAI将軍が作業中に残るので、ここでは数えない。
    const unitWorking = working.some(agent => agent.agent !== "AI将軍");
    // 承認した操作の返答を待っている間は作業中として出す（承認直後で記録がまだないときも）。
    // ただし、今回の操作の記録が長時間実行中になったら、返答を待っているだけで作業中とは言えないので数えない。
    // 今回の操作の記録は、承認より後にできた同じ社員の記録だけ。社員名が同じだけの古い記録は使わない。
    // 承認したときに基準がなかった操作や、いま実行ログが取れない間は、今回の操作の記録を特定できない。
    // そのあいだは作業中とも長時間実行中とも言わず、「応答待ち・実行状態は未確認」として分けて出す。
    const approvedAgent = demoRunningAction ? ACTION_AGENTS[demoRunningAction] : null;
    const unidentified = demoRunningAction !== null && (demoRunningAfterId === null || activities === null);
    const approvedRecord = demoRunningAction !== null && !unidentified
        ? activities.find(activity => activity.agent === approvedAgent && Number(activity.id) > demoRunningAfterId)
        : undefined;
    const awaitingApproved = demoRunningAction !== null && !unidentified && approvedRecord?.status !== "長時間実行中";
    setWorkInProgress(unitWorking || awaitingApproved);
    setLongRunningUnits(agents.some(agent => agent.agent !== "AI将軍" && agent.status === "長時間実行中"));
    setAwaitingUnconfirmed(unidentified);

    // 承認直後は、サーバーが記録する前の巡回で「誰も作業していない」と返ることがある。
    if (working.length === 0 && awaitingApproved) {
        showDemoWorking(demoRunningAction);
        return;
    }
    if (working.length === 0 && unidentified) {
        showDemoWorking(demoRunningAction, AWAITING_UNCONFIRMED, "操作の応答を待っています");
        return;
    }

    if (working.length === 0 && activities === null) {
        agentBox.textContent = UNAVAILABLE;
        return;
    }
    const shown = working.length > 0
        ? working.map(agent => ({ agent: agent.agent, action: agent.lastAction, status: "作業中" }))
        : activities.slice(0, 1);

    agentBox.replaceChildren();
    if (shown.length === 0) {
        agentBox.textContent = "まだ実行記録がありません。";
        return;
    }
    shown.forEach(item => {
        const row = document.createElement("div");
        row.className = "demo-agent-row";
        row.dataset.agentStatus = item.status;
        const name = document.createElement("strong");
        name.textContent = item.agent;
        const action = document.createElement("span");
        action.textContent = item.action;
        const state = document.createElement("span");
        state.className = "demo-agent-state";
        state.textContent = item.status;
        row.append(name, action, state);
        agentBox.appendChild(row);
    });
}

// デモの数字は renderMoney が HUD と同時に書き出す。ここでは担当AI社員とログだけを出す。
function renderDemo(agents, activities) {
    renderDemoAgents(agents, activities);

    // 過去の記録は記録された時刻のまま出す。新しい処理に見せかけない。
    const log = document.getElementById("demo-log");
    log.replaceChildren();
    if (activities === null) {
        log.textContent = UNAVAILABLE;
        return;
    }
    if (activities.length === 0) {
        log.textContent = "まだ実行記録がありません。";
        return;
    }
    // 横長のPCは縦に余裕があるので多めに出す。巡回で取得済みの20件から選ぶだけで、追加の取得はしない。
    const rows = window.matchMedia("(min-width: 1024px) and (orientation: landscape)").matches ? 8 : 4;
    activities.slice(0, rows).forEach(activity => {
        const row = document.createElement("div");
        row.className = highlightedActivityIds.has(activity.id) ? "demo-log-row is-new" : "demo-log-row";
        row.dataset.agentStatus = activity.status;
        const time = document.createElement("span");
        time.className = "demo-log-time";
        time.textContent = activity.startedAt ? activity.startedAt.slice(11, 16) : "";
        const body = document.createElement("span");
        body.textContent = `${activity.agent}：${activity.action}`
            + (activity.detail ? `（${activity.detail}）` : "");
        const state = document.createElement("span");
        state.className = "demo-agent-state";
        state.textContent = activity.status;
        row.append(time, body, state);
        log.appendChild(row);
    });
}

// デモ表示の中で承認できるようにする。実行は通常画面の承認カードと同じ処理を使う。
// target は承認の対象（執筆のテーマ・想定読者）。デモ表示の承認欄には出さず、data 属性に置く（会話画面の承認欄が表示する）。
function showDemoApproval(label, runButton, cancelButton, target = null) {
    const box = document.getElementById("demo-approval");
    box.dataset.theme = target?.theme ?? "";
    box.dataset.audience = target?.audience ?? "";
    const approve = document.getElementById("demo-approve");
    const decline = document.getElementById("demo-decline");
    document.getElementById("demo-approval-text").textContent = label;
    approve.disabled = false;
    decline.disabled = false;
    document.getElementById("demo-approval").classList.remove("is-approved");
    approve.onclick = () => {
        approve.disabled = true;
        decline.disabled = true;
        // 押したあとも押せそうに見えると、映像では承認待ちのままに見える。
        document.getElementById("demo-approval").classList.add("is-approved");
        document.getElementById("demo-approval-text").textContent = `承認しました。${label}`;
        runButton.click();
    };
    decline.onclick = () => {
        cancelButton.click();
        hideDemoApproval();
    };
    document.getElementById("demo-approval").hidden = false;
}

function hideDemoApproval() {
    document.getElementById("demo-approval").hidden = true;
}

function openDemo() {
    demoOverlay.hidden = false;
    document.body.classList.add("demo-open");
    loadCommandCenter();
}

function closeDemo() {
    demoOverlay.hidden = true;
    document.body.classList.remove("demo-open");
}

document.getElementById("demo-open").addEventListener("click", openDemo);
document.getElementById("demo-close").addEventListener("click", closeDemo);
document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !demoOverlay.hidden) closeDemo();
});

document.getElementById("demo-ask").addEventListener("click", () => {
    if (!SpeechRecognitionClass) {
        setDemoSubtitle("このブラウザは音声入力に対応していません。", null);
        return;
    }
    voiceInputButton.click();
});

// ===== お金と作業時間の数字 =====
// 集計はサーバーの RevenueRepository.getSummary の1か所だけで、/api/command-center の money と
// /api/revenue/summary が同じ形で返す。画面への書き出しも renderMoney の1か所だけ。
// 数字の出し方や出す場所を変えるときは、下の MONEY_FIELDS の表だけを直す。
function formatYenSuffix(value) {
    return `${Number(value ?? 0).toLocaleString("ja-JP")}円`;
}

const MONEY_FIELDS = [
    {
        name: "売上",
        value: money => money.totalRevenue,
        recorded: money => money.revenueRecorded,
        targets: [["hud-revenue", formatYenSuffix], ["demo-revenue", formatYenSuffix],
                  ["total-revenue", formatYen]]
    },
    {
        // 案件利益＝売上−案件の直接経費。月々の費用は差し引かない（二重計上を防ぐため）。
        name: "案件利益",
        value: money => money.totalProfit,
        recorded: money => money.revenueRecorded,
        targets: [["hud-profit", formatYenSuffix], ["demo-profit", formatYenSuffix],
                  ["total-profit", formatYen]]
    },
    {
        name: "作業時間",
        value: money => money.totalWorkMinutes,
        recorded: money => money.revenueRecorded,
        targets: [["hud-work-time", formatMinutes], ["demo-work", formatMinutes],
                  ["total-work-time", formatWorkTime]]
    },
    {
        // 月々の費用は手入力した記録の合計。OpenAIやAzureの実請求額ではない。
        name: "月々の費用",
        value: money => money.monthlyCost,
        recorded: money => money.monthlyCostRecorded,
        targets: [["hud-ai-cost", formatYenSuffix], ["demo-cost", formatYenSuffix],
                  ["metrics-total-cost", formatYenSuffix]]
    },
    {
        // 直接経費も売上と同じ売上記録の合計。記録が1件もなければ「未記録」、0円の記録があれば0円。
        name: "直接経費",
        value: money => money.totalExpense,
        recorded: money => money.revenueRecorded,
        targets: [["total-expense", formatYen]]
    }
];

// money が null のとき（サーバーに届かない・集計に失敗した）は、0や未記録に見せず「取得できません」。
// 記録が1件もないときの0は実績0ではないので「未記録」。
function renderMoney(money) {
    MONEY_FIELDS.forEach(field => {
        field.targets.forEach(([id, format]) => {
            let text;
            if (money == null) {
                text = "取得できません";
            } else if (!field.recorded(money)) {
                text = "未記録";
            } else {
                text = format(field.value(money));
            }
            document.getElementById(id).textContent = text;
        });
    });
}

// 費用を記録・削除した直後など、数字だけを更新したいときに使う（記録一覧や分析は読み直さない）。
async function refreshMoney() {
    try {
        const response = await fetch("/api/revenue/summary");
        renderMoney(response.ok ? await response.json() : null);
    } catch (error) {
        console.error(error);
        renderMoney(null);
    }
}

function formatMinutes(minutes) {
    const value = Number(minutes ?? 0);
    if (value <= 0) return "0分";
    const hours = Math.floor(value / 60);
    return hours > 0 ? `${hours}時間${value % 60}分` : `${value}分`;
}

async function loadCommandCenter() {
    try {
        const response = await fetch("/api/command-center");
        if (!response.ok) throw new Error(await response.text());
        renderCommandCenter(await response.json());
    } catch (error) {
        console.error(error);
        // サーバーに届かないときも、前の数字を出し続けたり0に見せたりせず「取得できません」と出す。
        renderCommandCenter({});
    }
}

// 項目ごとに、取得に失敗した（null・欠けている）ときは「取得できません」と出す。
// 失敗を「0本」「タスクなし」「全員待機中」などの実績ゼロと見せないため、?? [] や ?? 0 で埋めない。
const UNAVAILABLE = "取得できません";

function renderCommandCenter(data) {
    const numbers = data.numbers ?? null;
    const agents = data.agents ?? null;
    const activities = data.activities ?? null;

    renderMoney(data.money ?? null);
    document.getElementById("hud-articles").textContent =
        numbers === null ? UNAVAILABLE : `${numbers.articleCount}本`;
    document.getElementById("hud-posts").textContent =
        numbers === null ? UNAVAILABLE : `${numbers.approvedPosts}件`;

    renderHudTasks(data.priorityTasks ?? null);
    renderHudAgents(agents);
    if (activities !== null) announceCompletions(activities);
    renderHudLog(activities);
    renderDemo(agents, activities);
    // 会話の欄と「いま確認すること」（talk-visual.js）にも同じデータを渡す。表示だけで、ここでの失敗はほかの表示・報告に影響させない。
    if (typeof window.renderTalkPanels === "function") {
        try {
            window.renderTalkPanels(agents, activities, data);
        } catch (error) {
            console.error(error);
        }
    }
}

function renderUnavailable(container) {
    const message = document.createElement("p");
    message.className = "author-facts-empty";
    message.textContent = UNAVAILABLE;
    container.replaceChildren(message);
}

function renderHudTasks(tasks) {
    const list = document.getElementById("hud-tasks");
    if (tasks === null) {
        renderUnavailable(list);
        return;
    }
    list.replaceChildren();
    if (tasks.length === 0) {
        const empty = document.createElement("p");
        empty.className = "author-facts-empty";
        empty.textContent = "未完了のタスクはありません。";
        list.appendChild(empty);
        return;
    }
    tasks.forEach(task => {
        const row = document.createElement("div");
        row.className = `hud-task priority-${task.priority ?? ""}`;
        const name = document.createElement("strong");
        name.textContent = task.taskName;
        const meta = document.createElement("span");
        meta.textContent = `優先度 ${task.priority}　${task.status}`
            + (task.assignedAgent ? `　担当 ${task.assignedAgent}` : "");
        row.append(name, meta);
        list.appendChild(row);
    });
}

function renderHudAgents(agents) {
    const list = document.getElementById("hud-agents");
    if (agents === null) {
        renderUnavailable(list);
        return;
    }
    list.replaceChildren();
    agents.forEach(agent => {
        const row = document.createElement("div");
        row.className = "hud-agent";
        row.dataset.agentStatus = agent.status;

        const name = document.createElement("strong");
        name.textContent = agent.agent;
        const state = document.createElement("span");
        state.className = "hud-agent-state";
        state.textContent = agent.status;
        const last = document.createElement("span");
        last.className = "hud-agent-last";
        last.textContent = agent.lastAction || "まだ稼働していません";

        row.append(name, state, last);
        list.appendChild(row);
    });
}

// 新しく終わった作業を見つけて報告する。読み込み直後の分は報告しない。
// 話している間（聞き取り・読み上げ・会話・拍手起動の待ち受け）に届いた報告は預かり、
// 待機に戻ったら1回だけ読み上げる。字幕と実行ログの強調は、届いたときにすぐ出す。
const MAX_REPORTS_READ = 3;
const REPORT_START_TIMEOUT_MS = 5000;
const REPORT_RETRY_MS = 5000;
// 読み上げを始められない状態が続いたら、自動の再試行はここで止める（報告は預かったまま）。
// 新しい報告が届くか、何かの読み上げが始まったら、もう一度試す。
const REPORT_MAX_START_FAILURES = 3;
let reportedActivityIds = null;        // 報告済み、または読み込んだ時点で終わっていた記録の id
let highlightedActivityIds = new Set();
let pendingReports = [];               // まだ読み上げを始めていない報告（古い順）
let reportSpeaking = false;
let reportRetryAt = 0;
let reportStartFailures = 0;

function reportMessage(activity) {
    const done = activity.status === "完了";
    const seconds = activity.durationSeconds ? `${activity.durationSeconds}秒で` : "";
    const detail = activity.detail ? `。${activity.detail}` : "";
    return done
        ? `${activity.agent}が「${activity.action}」を${seconds}終えました${detail}`
        : `${activity.agent}の「${activity.action}」が失敗しました${detail}`;
}

// 1件ならそのまま。複数なら件数を言い、4件以上は新しい3件だけ読んで残りは実行ログに任せる。
function reportText(messages) {
    if (messages.length === 1) return messages[0];
    const read = messages.slice(-MAX_REPORTS_READ);
    const skipped = messages.length - read.length;
    return `${messages.length}件の報告があります。`
        + (skipped > 0 ? `新しい${read.length}件です。` : "")
        + read.join("。")
        + (skipped > 0 ? `。ほか${skipped}件は実行ログを確認してください。` : "");
}

function announceCompletions(activities) {
    // AI将軍の返答は、その場で読み上げている。終わったことを二重に報告しない。
    const finished = activities.filter(activity =>
        activity.agent !== "AI将軍"
        && (activity.status === "完了" || activity.status === "エラー"));

    if (reportedActivityIds === null) {
        reportedActivityIds = new Set(finished.map(activity => activity.id));
        return;
    }

    // 1回の巡回の間に複数終わっても、すべて報告する。id の大小ではなく、まだ報告していないかで見る。
    const arrived = finished.filter(activity => !reportedActivityIds.has(activity.id)).reverse();
    // 一覧（直近20件）から外れた id は二度と戻らないので、覚えておく必要がない。
    const listed = new Set(activities.map(activity => activity.id));
    reportedActivityIds = new Set([...reportedActivityIds].filter(id => listed.has(id)));
    arrived.forEach(activity => reportedActivityIds.add(activity.id));

    if (arrived.length > 0) {
        highlightedActivityIds = new Set(arrived.map(activity => activity.id));
        const messages = arrived.map(reportMessage);
        setDemoSubtitle(null, reportText(messages));
        pendingReports.push(...messages);
        reportStartFailures = 0;
    }
    speakPendingReports();
}

// マイクが開いている間や話している間に読み上げると、自分の声を拾ったり会話を遮ったりする。
function canSpeakReports() {
    if (!window.speechSynthesis || reportSpeaking || Date.now() < reportRetryAt) return false;
    if (reportStartFailures >= REPORT_MAX_START_FAILURES) return false;
    const micOpen = voiceSessionActive || Boolean(handsFreeStream) || voiceListening;
    const busy = ["listening", "confirming", "thinking", "speaking", "waiting", "ended"]
        .includes(currentVoiceState);
    return !micOpen && !busy;
}

function speakPendingReports() {
    if (pendingReports.length === 0 || !canSpeakReports()) return;

    // 一覧から外すのは読み上げが始まってから。始められなかった報告は失わずに次の機会へ回す。
    const attempt = { count: pendingReports.length, started: false, abandoned: false };
    let startTimer = null;
    // 始められなかったときは少し待って再試行する。ほかの読み上げや聞き取りに止められたときは、失敗に数えない。
    const retryLater = countAsFailure => {
        reportSpeaking = false;
        reportRetryAt = Date.now() + REPORT_RETRY_MS;
        if (countAsFailure) reportStartFailures++;
    };
    const failedMessage = () => reportStartFailures >= REPORT_MAX_START_FAILURES
        ? "AI社員の報告を読み上げられないため、自動の読み上げを止めました。実行ログを確認してください。"
        : "AI社員の報告を読み上げられませんでした。少ししてからもう一度読み上げます。";
    reportSpeaking = true;
    speakAnswer(reportText(pendingReports), {
        speakingMessage: "AI社員の報告を読み上げています。",
        failedMessage,
        abandoned: () => attempt.abandoned,
        // 諦めた読み上げが遅れて始まった。再試行と重なって二重に聞こえないよう、ほかに読み上げていなければ止める。
        lateStart: () => {
            if (currentVoiceState !== "speaking") cancelSpeech();
        },
        started: () => {
            attempt.started = true;
            clearTimeout(startTimer);
            // 読み上げ中に届いた報告は、この後ろに残って次に読む。途中で止められても繰り返さない。
            pendingReports = pendingReports.slice(attempt.count);
        },
        settled: reason => {
            clearTimeout(startTimer);
            if (attempt.started) {
                reportSpeaking = false;
                return;
            }
            retryLater(reason !== "interrupted" && reason !== "canceled");
        }
    });
    // 開始の通知も失敗の通知も来ないまま止まることがあるので、待ちすぎたら諦めて次の機会に回す。
    // 諦めたあとに届く通知は、この読み上げのものとしては使わない。
    startTimer = setTimeout(() => {
        if (attempt.started) return;
        attempt.abandoned = true;
        retryLater(true);
        cancelSpeech();
        if (currentVoiceState === "speaking") {
            voiceStopButton.hidden = true;
            setVoiceState("idle", failedMessage());
        }
    }, REPORT_START_TIMEOUT_MS);
}

function renderHudLog(activities) {
    const list = document.getElementById("hud-log");
    if (activities === null) {
        renderUnavailable(list);
        return;
    }
    list.replaceChildren();
    if (activities.length === 0) {
        const empty = document.createElement("p");
        empty.className = "author-facts-empty";
        empty.textContent = "まだ実行記録がありません。";
        list.appendChild(empty);
        return;
    }
    activities.forEach(activity => {
        const row = document.createElement("div");
        row.className = highlightedActivityIds.has(activity.id)
            ? "hud-log-row is-new"
            : "hud-log-row";
        row.dataset.agentStatus = activity.status;

        const time = document.createElement("span");
        time.className = "hud-log-time";
        time.textContent = activity.startedAt ? activity.startedAt.slice(11, 16) : "";

        const body = document.createElement("span");
        const duration = activity.durationSeconds ? `（${activity.durationSeconds}秒）` : "";
        body.textContent = `${activity.agent}：${activity.action}${duration}`
            + (activity.detail ? ` — ${activity.detail}` : "");

        const state = document.createElement("span");
        state.className = "hud-agent-state";
        state.textContent = activity.status;

        row.append(time, body, state);
        list.appendChild(row);
    });
}

// 開いたときにDBを確認し、前回から変化があるときだけ報告する。AIは呼ばない。
let latestReport = null;

// 項目が null（取得に失敗）のときは「取得できません」。本当に0件・なし・未登録のときだけそう言う。
function reportLines(report) {
    if (report.available === false) {
        return [`前回からの変化：${UNAVAILABLE}`];
    }
    const lines = [];
    lines.push(report.unfinishedCount == null
        ? `未完了のタスク：${UNAVAILABLE}`
        : `未完了のタスク：${report.unfinishedCount}件`);
    if (report.priorityTasks == null) {
        lines.push(`最優先：${UNAVAILABLE}`);
    } else if (report.priorityTasks.length > 0) {
        lines.push(`最優先：${report.priorityTasks[0].taskName}（${report.priorityTasks[0].priority}）`);
    }
    lines.push(report.waitingApprovals == null
        ? `確認待ち：${UNAVAILABLE}`
        : `確認待ち：${report.waitingApprovals}件`);

    // 状態が取れなかったときに「全員待機中」と言わない。
    if (report.agents == null) {
        lines.push(`AI社員：${UNAVAILABLE}`);
    } else {
        const working = report.agents.filter(agent => agent.status !== "待機中");
        lines.push(working.length === 0
            ? "AI社員：全員待機中"
            : `AI社員：${working.map(a => `${a.agent}（${a.status}）`).join("、")}`);
    }

    if (report.recentErrors == null) {
        lines.push(`直近のエラー：${UNAVAILABLE}`);
    } else {
        lines.push(report.recentErrors.length === 0
            ? "直近のエラー：なし"
            : `直近のエラー：${report.recentErrors.map(e => `${e.agent} ${e.action}`).join("、")}`);
    }

    const last = report.lastCompleted;
    if (last == null) {
        lines.push(`最後に完了した作業：${UNAVAILABLE}`);
    } else {
        lines.push(last.action === "未登録"
            ? "最後に完了した作業：未登録"
            : `最後に完了した作業：${last.agent} ${last.action}${last.detail ? `（${last.detail}）` : ""}`);
    }

    lines.push(`次に行うべき作業：${report.nextAction}`);
    lines.push(`Azureの利用状況：${report.usage.azure}`);
    lines.push(`OpenAIの利用状況：${report.usage.openai}`);
    return lines;
}

async function loadReport() {
    try {
        const response = await fetch("/api/report");
        // 取得に失敗したときは、黙って隠さず「取得できません」と出す。
        renderReportPanel(response.ok ? await response.json() : { available: false, changed: true });
    } catch (error) {
        console.error(error);
        // 通信そのものが失敗したときも同じ。
        renderReportPanel({ available: false, changed: true });
    }
}

function renderReportPanel(report) {
    latestReport = report;

    const panel = document.getElementById("report-panel");
    if (!report.changed) {
        panel.hidden = true;
        return;
    }
    // 要点（未完了・最優先・確認待ち・直近のエラー、取れなかったときはその1行）を先に出し、残りは「詳細」に入れる。
    // 文は reportLines のまま（読み上げる文と同じ）。分けて並べるだけで、項目は増やしも減らしもしない。
    const body = document.getElementById("report-body");
    body.replaceChildren();
    const KEY_PREFIXES = ["前回からの変化：", "未完了のタスク：", "最優先：", "確認待ち：", "直近のエラー："];
    const lines = reportLines(report);
    const keyLines = lines.filter(line => KEY_PREFIXES.some(prefix => line.startsWith(prefix)));
    const detailLines = lines.filter(line => !keyLines.includes(line));
    const paragraph = (line, className) => {
        const row = document.createElement("p");
        if (className) row.className = className;
        row.textContent = line;
        return row;
    };
    const key = document.createElement("div");
    key.className = "report-key";
    keyLines.forEach(line => key.appendChild(paragraph(line)));
    const details = document.createElement("details");
    details.className = "report-details";
    const summary = document.createElement("summary");
    summary.textContent = "詳細";
    details.appendChild(summary);
    detailLines.forEach(line => details.appendChild(paragraph(line)));
    details.appendChild(paragraph(`前回の確認：${report.lastReportedAt ?? UNAVAILABLE}`, "report-footer"));
    body.append(key, details);
    panel.hidden = false;
}

document.getElementById("report-seen").addEventListener("click", async () => {
    if (!latestReport) return;
    // 報告そのものが取れなかったときは、確認済みの記録（前回の目印）を空で上書きしない。
    if (latestReport.available === false) {
        document.getElementById("report-panel").hidden = true;
        return;
    }
    await fetch("/api/report/seen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signature: latestReport.signature })
    });
    document.getElementById("report-panel").hidden = true;
});

document.getElementById("report-speak").addEventListener("click", () => {
    if (!latestReport) return;
    speakAnswer(reportLines(latestReport).join("。"));
});

loadReport();

function startHudUpdates() {
    loadCommandCenter();
    clearInterval(hudTimer);
    hudTimer = setInterval(loadCommandCenter, 5000);
}

startHudUpdates();

// 見えていない間は、動きもDBへの問い合わせも止める。
document.addEventListener("visibilitychange", () => {
    document.body.classList.toggle("animations-paused", document.hidden);
    if (document.hidden) {
        clearInterval(hudTimer);
        hudTimer = null;
    } else if (!hudTimer) {
        startHudUpdates();
    }
});

async function loadMetrics() {
    try {
        const response = await fetch("/api/metrics");
        if (!response.ok) throw new Error(await response.text());
        const data = await response.json();

        renderMetricsSummary(data.summary ?? null);
        renderMetrics(data.entries ?? []);
        renderCosts(data.costs ?? []);
    } catch (error) {
        console.error(error);
        renderMetricsSummary(null);
    }
}

// 集計に失敗したとき（null）は、「0本」と見せず「取得できません」と出す。
function renderMetricsSummary(summary) {
    const articles = document.getElementById("metrics-article-count");
    const writing = document.getElementById("metrics-avg-writing");
    const posts = document.getElementById("metrics-approved-posts");
    if (summary === null) {
        articles.textContent = UNAVAILABLE;
        writing.textContent = UNAVAILABLE;
        posts.textContent = UNAVAILABLE;
        return;
    }
    const seconds = Number(summary.averageWritingSeconds);
    articles.textContent = `${summary.articleCount}本`;
    writing.textContent = seconds > 0 ? `${Math.floor(seconds / 60)}分${seconds % 60}秒` : "--";
    posts.textContent = `${summary.approvedPosts}件`;
}

function renderMetrics(entries) {
    const list = document.getElementById("metrics-list");
    list.replaceChildren();
    if (entries.length === 0) {
        const empty = document.createElement("p");
        empty.className = "author-facts-empty";
        empty.textContent = "まだ記録がありません。公開した翌日から記録を始めてください。";
        list.appendChild(empty);
        return;
    }
    entries.forEach(entry => {
        const row = document.createElement("div");
        row.className = "author-fact";

        const date = document.createElement("span");
        date.className = "author-fact-category";
        date.textContent = entry.measuredOn;

        const body = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = entry.title;
        const numbers = document.createElement("p");
        const rate = entry.purchaseRate ? `　購入率 ${entry.purchaseRate}%` : "";
        numbers.textContent =
            `閲覧 ${entry.views}　クリック ${entry.clicks}　購入 ${entry.purchases}${rate}`
            + (entry.memo ? `\n${entry.memo}` : "");
        body.append(title, numbers);

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "secondary-button";
        remove.textContent = "削除";
        remove.addEventListener("click", async () => {
            if (!window.confirm("この記録を削除しますか？")) return;
            await fetch(`/api/metrics/${entry.id}`, { method: "DELETE" });
            loadMetrics();
        });

        row.append(date, body, remove);
        list.appendChild(row);
    });
}

function renderCosts(costs) {
    const list = document.getElementById("costs-list");
    list.replaceChildren();
    costs.forEach(cost => {
        const row = document.createElement("div");
        row.className = "author-fact";

        const month = document.createElement("span");
        month.className = "author-fact-category";
        month.textContent = cost.month;

        const body = document.createElement("div");
        const service = document.createElement("strong");
        service.textContent = cost.service;
        const amount = document.createElement("p");
        amount.textContent = `${Number(cost.amount).toLocaleString("ja-JP")}円`;
        body.append(service, amount);

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "secondary-button";
        remove.textContent = "削除";
        remove.addEventListener("click", async () => {
            await fetch(`/api/metrics/costs/${cost.id}`, { method: "DELETE" });
            loadMetrics();
            refreshMoney();
        });

        row.append(month, body, remove);
        list.appendChild(row);
    });
}

document.getElementById("metric-add").addEventListener("click", async () => {
    const status = document.getElementById("metrics-status");
    const payload = {
        title: document.getElementById("metric-title").value.trim(),
        measuredOn: document.getElementById("metric-date").value,
        views: Number(document.getElementById("metric-views").value),
        clicks: Number(document.getElementById("metric-clicks").value),
        purchases: Number(document.getElementById("metric-purchases").value),
        memo: document.getElementById("metric-memo").value.trim()
    };
    if (!payload.title || !payload.measuredOn) {
        status.textContent = "記事名と計測日を入力してください。";
        return;
    }
    try {
        const response = await fetch("/api/metrics", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error(await response.text());
        document.getElementById("metric-memo").value = "";
        status.textContent = "記録しました。";
        loadMetrics();
    } catch (error) {
        status.textContent = "記録できませんでした。";
        console.error(error);
    }
});

document.getElementById("cost-add").addEventListener("click", async () => {
    const status = document.getElementById("metrics-status");
    const payload = {
        month: document.getElementById("cost-month").value,
        service: document.getElementById("cost-service").value.trim(),
        amount: Number(document.getElementById("cost-amount").value)
    };
    if (!payload.month || !payload.service) {
        status.textContent = "対象月とサービス名を入力してください。";
        return;
    }
    try {
        const response = await fetch("/api/metrics/costs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error(await response.text());
        status.textContent = "費用を記録しました。";
        loadMetrics();
        refreshMoney();
    } catch (error) {
        status.textContent = "費用を記録できませんでした。";
        console.error(error);
    }
});

loadMetrics();

const postList = document.getElementById("post-list");

async function loadPosts() {
    try {
        const response = await fetch("/api/posts");
        if (!response.ok) throw new Error(await response.text());
        renderPosts(await response.json());
    } catch (error) {
        console.error(error);
    }
}

function renderPosts(posts) {
    postList.replaceChildren();
    if (posts.length === 0) {
        const empty = document.createElement("p");
        empty.className = "author-facts-empty";
        empty.textContent = "まだ投稿案がありません。「投稿案を3本作る」を押してください。";
        postList.appendChild(empty);
        return;
    }
    posts.forEach(post => {
        const card = document.createElement("div");
        card.className = `post-card ${post.status === "承認済み" ? "is-approved" : ""}`;

        const head = document.createElement("div");
        head.className = "post-card-head";
        const intent = document.createElement("span");
        intent.className = "author-fact-category";
        intent.textContent = post.intent;
        const state = document.createElement("span");
        state.className = "post-card-status";
        state.textContent = post.status;
        head.append(intent, state);

        const body = document.createElement("p");
        body.textContent = post.content;

        const count = document.createElement("span");
        count.className = "post-card-count";
        count.textContent = `${post.content.length}文字`;

        const actions = document.createElement("div");
        actions.className = "post-card-actions";

        const copy = document.createElement("button");
        copy.type = "button";
        copy.className = "secondary-button";
        copy.textContent = "コピー";
        copy.addEventListener("click", async () => {
            await navigator.clipboard.writeText(post.content);
            document.getElementById("post-status").textContent = "コピーしました。Xに貼り付けて投稿してください。";
        });
        actions.appendChild(copy);

        if (post.status === "承認待ち") {
            const approve = document.createElement("button");
            approve.type = "button";
            approve.className = "secondary-button";
            approve.textContent = "承認";
            approve.addEventListener("click", async () => {
                await fetch(`/api/posts/${post.id}/approve`, { method: "POST" });
                loadPosts();
            });

            const reject = document.createElement("button");
            reject.type = "button";
            reject.className = "secondary-button";
            reject.textContent = "却下";
            reject.addEventListener("click", async () => {
                await fetch(`/api/posts/${post.id}/reject`, { method: "POST" });
                loadPosts();
            });
            actions.append(approve, reject);
        }

        card.append(head, body, count, actions);
        postList.appendChild(card);
    });
}

document.getElementById("post-generate").addEventListener("click", async () => {
    const button = document.getElementById("post-generate");
    const status = document.getElementById("post-status");
    button.disabled = true;
    button.textContent = "発信AIが作成中...";
    const startedAt = Date.now();
    const showElapsed = () => {
        status.textContent = `投稿案を作っています。${Math.floor((Date.now() - startedAt) / 1000)}秒経過。`;
    };
    showElapsed();
    const timer = setInterval(showElapsed, 1000);
    try {
        const response = await fetch("/api/posts/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ note: document.getElementById("post-note").value.trim() })
        });
        if (!response.ok) throw new Error(await response.text());
        const result = await response.json();
        if (result.errorCode) {
            throw new Error(`投稿案を作れませんでした。診断コード: ${result.errorCode}`);
        }
        status.textContent = `${result.status}。内容を確認して、承認かコピーをしてください。`;
        loadPosts();
    } catch (error) {
        status.textContent = error instanceof Error ? error.message : "投稿案を作れませんでした。";
        console.error(error);
    } finally {
        clearInterval(timer);
        button.disabled = false;
        button.textContent = "投稿案を3本作る";
    }
});

loadPosts();

const authorFactsList = document.getElementById("author-facts-list");

async function loadAuthorFacts() {
    try {
        const response = await fetch("/api/author-facts");
        if (!response.ok) throw new Error(await response.text());
        renderAuthorFacts(await response.json());
    } catch (error) {
        console.error(error);
    }
}

function renderAuthorFacts(facts) {
    authorFactsList.replaceChildren();
    if (facts.length === 0) {
        const empty = document.createElement("p");
        empty.className = "author-facts-empty";
        empty.textContent = "まだ何も記憶していません。取材に答えると、ここに貯まります。";
        authorFactsList.appendChild(empty);
        return;
    }
    facts.forEach(item => {
        const row = document.createElement("div");
        row.className = "author-fact";

        const badge = document.createElement("span");
        badge.className = "author-fact-category";
        badge.textContent = item.category;

        const body = document.createElement("div");
        const topic = document.createElement("strong");
        topic.textContent = item.topic;
        const fact = document.createElement("p");
        fact.textContent = item.fact;
        body.append(topic, fact);

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "secondary-button";
        remove.textContent = "削除";
        remove.addEventListener("click", async () => {
            if (!window.confirm("この記憶を削除しますか？")) return;
            await fetch(`/api/author-facts/${item.id}`, { method: "DELETE" });
            loadAuthorFacts();
        });

        row.append(badge, body, remove);
        authorFactsList.appendChild(row);
    });
}

async function saveAuthorFact(category, topic, fact) {
    const response = await fetch("/api/author-facts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, topic, fact })
    });
    if (!response.ok) throw new Error(await response.text());
}

document.getElementById("author-fact-add").addEventListener("click", async () => {
    const status = document.getElementById("author-facts-status");
    const topic = document.getElementById("author-fact-topic");
    const fact = document.getElementById("author-fact-text");
    if (!topic.value.trim() || !fact.value.trim()) {
        status.textContent = "項目と内容を入力してください。";
        return;
    }
    try {
        await saveAuthorFact(
            document.getElementById("author-fact-category").value,
            topic.value.trim(),
            fact.value.trim());
        topic.value = "";
        fact.value = "";
        status.textContent = "記憶に追加しました。";
        loadAuthorFacts();
    } catch (error) {
        status.textContent = "記憶に追加できませんでした。";
        console.error(error);
    }
});

document.getElementById("writer-interview-remember").addEventListener("click", async () => {
    const button = document.getElementById("writer-interview-remember");
    const status = document.getElementById("writer-interview-status");
    const answered = collectInterviewAnswers().filter(item => item.answer.trim());
    if (answered.length === 0) {
        status.textContent = "記憶できる回答がありません。";
        return;
    }
    button.disabled = true;
    try {
        for (const item of answered) {
            await saveAuthorFact("その他", item.question.slice(0, 255), item.answer.trim());
        }
        status.textContent = `${answered.length}件を記憶しました。次からは同じことを聞かれません。`;
        loadAuthorFacts();
    } catch (error) {
        status.textContent = "記憶できませんでした。";
        console.error(error);
    } finally {
        button.disabled = false;
    }
});

loadAuthorFacts();

const WRITER_JOB_TIMEOUT_MS = 5 * 60 * 1000;
let writerJobTimer = null;

function setWriterBusy(busy) {
    const button = document.getElementById("writer-generate");
    button.disabled = busy;
    button.textContent = busy ? "ライターAIが執筆中..." : "記事の下書きを作る";
}

function applyWriterJobResult(job) {
    for (const [field, id] of Object.entries(writerOutputIds)) {
        document.getElementById(id).value = job[field] ?? "";
    }
    document.getElementById("writer-result").hidden = false;
    saveWriterDraft();
}

// 執筆はサーバー側で動くので、画面を閉じても進む。開き直したら状態を見に行く。
function watchWriterJob(jobId, startedAt) {
    const status = document.getElementById("writer-status");
    clearInterval(writerJobTimer);
    setWriterBusy(true);

    const check = async () => {
        const seconds = Math.floor((Date.now() - startedAt) / 1000);
        try {
            const response = await fetch(`/api/ai/writer/jobs/${jobId}`);
            if (!response.ok) throw new Error(await response.text());
            const job = await response.json();

            if (job.status === "完了") {
                clearInterval(writerJobTimer);
                applyWriterJobResult(job);
                setWriterBusy(false);
                status.textContent = "下書きを作成しました。内容を確認して修正してください。";
                document.getElementById("writer-result")
                    .scrollIntoView({ behavior: "smooth", block: "start" });
                return;
            }
            if (job.status === "失敗") {
                clearInterval(writerJobTimer);
                setWriterBusy(false);
                const messages = {
                    "WAI-CONFIG": "AI設定を確認する必要があります。",
                    "WAI-API": "生成APIとの通信で失敗しました。",
                    "WAI-EMPTY": "生成APIから文章が返りませんでした。",
                    "WAI-FORMAT": "文章は返りましたが、項目の分割に失敗しました。",
                    "WAI-DB": "依頼をデータベースへ保存できませんでした。"
                };
                status.textContent =
                    `${messages[job.errorCode] ?? "下書きを作成できませんでした。"} 診断コード: ${job.errorCode}`;
                return;
            }
            if (Date.now() - startedAt > WRITER_JOB_TIMEOUT_MS) {
                clearInterval(writerJobTimer);
                setWriterBusy(false);
                status.textContent =
                    "執筆が終わりません。サーバーが再起動した可能性があります。もう一度お試しください。";
                return;
            }
            status.textContent =
                `執筆中です。${seconds}秒経過（1〜2分かかります）。この画面を閉じても執筆は続きます。`;
        } catch (error) {
            console.error(error);
        }
    };

    check();
    writerJobTimer = setInterval(check, 3000);
}

async function resumeWriterJob() {
    try {
        const response = await fetch("/api/ai/writer/jobs/latest");
        if (!response.ok) return;
        const job = await response.json();
        if (!job.id) return;

        if (job.status === "受付" || job.status === "執筆中") {
            watchWriterJob(job.id, Date.now());
            return;
        }
        if (job.status === "完了" && !document.getElementById("writer-output-title").value.trim()) {
            applyWriterJobResult(job);
            document.getElementById("writer-status").textContent =
                "前回サーバーで作成した下書きを表示しています。";
        }
    } catch (error) {
        console.error(error);
    }
}

resumeWriterJob();

document.getElementById("writer-research-start").addEventListener("click", async () => {
    const button = document.getElementById("writer-research-start");
    const status = document.getElementById("writer-research-status");
    const sourceNotes = document.getElementById("writer-source-notes");
    const payload = {
        theme: document.getElementById("writer-theme").value.trim(),
        audience: document.getElementById("writer-audience").value.trim(),
        sourceNotes: sourceNotes.value.trim()
    };
    if (!payload.theme || !payload.audience) {
        status.textContent = "テーマと想定読者を入力してください。";
        return;
    }
    button.disabled = true;
    button.textContent = "軍師AIが分析中...";
    const startedAt = Date.now();
    const showElapsed = () => {
        const seconds = Math.floor((Date.now() - startedAt) / 1000);
        status.textContent = `需要と切り口を分析しています。${seconds}秒経過。`;
    };
    showElapsed();
    const elapsedTimer = setInterval(showElapsed, 1000);
    try {
        const response = await fetch("/api/ai/writer/research", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error(await response.text());
        const result = await response.json();
        if (result.errorCode) {
            throw new Error(`材料を用意できませんでした。診断コード: ${result.errorCode}`);
        }
        for (const [field, id] of Object.entries(researchOutputIds)) {
            document.getElementById(id).value = result[field] ?? "";
        }
        document.getElementById("writer-research-result").hidden = false;
        const material = result.material ?? "";
        if (!sourceNotes.value.trim()
            || window.confirm("「伝えたい内容」をAIの下書きで置き換えますか？\nキャンセルすると、今の内容はそのまま残ります。")) {
            sourceNotes.value = material;
        }
        saveWriterDraft();
        status.textContent = "材料を用意しました。空欄の項目をあなたの事実で埋めてください。";
    } catch (error) {
        status.textContent = error instanceof Error ? error.message : "材料を用意できませんでした。";
        console.error(error);
    } finally {
        clearInterval(elapsedTimer);
        button.disabled = false;
        button.textContent = "AIに材料を用意してもらう";
    }
});

document.getElementById("writer-marketing-start").addEventListener("click", async () => {
    const button = document.getElementById("writer-marketing-start");
    const status = document.getElementById("writer-marketing-status");
    const payload = {
        theme: document.getElementById("writer-theme").value.trim(),
        audience: document.getElementById("writer-audience").value.trim(),
        price: document.getElementById("writer-price").value.trim(),
        title: document.getElementById("writer-output-title").value.trim(),
        freeSection: document.getElementById("writer-output-free").value.trim(),
        paidSection: document.getElementById("writer-output-paid").value.trim()
    };
    if (!payload.title || !payload.freeSection) {
        status.textContent = "先に記事の下書きを作ってください。";
        return;
    }
    if (!payload.theme || !payload.audience) {
        status.textContent = "テーマと想定読者を入力してください。";
        return;
    }
    button.disabled = true;
    button.textContent = "営業AIが作成中...";
    const startedAt = Date.now();
    const showElapsed = () => {
        const seconds = Math.floor((Date.now() - startedAt) / 1000);
        status.textContent = `販売戦略を作成しています。${seconds}秒経過。`;
    };
    showElapsed();
    const elapsedTimer = setInterval(showElapsed, 1000);
    try {
        const response = await fetch("/api/ai/writer/marketing", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error(await response.text());
        const result = await response.json();
        if (result.errorCode) {
            throw new Error(`販売戦略を作れませんでした。診断コード: ${result.errorCode}`);
        }
        for (const [field, id] of Object.entries(marketingOutputIds)) {
            document.getElementById(id).value = result[field] ?? "";
        }
        document.getElementById("writer-marketing-result").hidden = false;
        saveWriterDraft();
        status.textContent = "販売戦略を作成しました。実行するかどうかはご自身で判断してください。";
    } catch (error) {
        status.textContent = error instanceof Error ? error.message : "販売戦略を作れませんでした。";
        console.error(error);
    } finally {
        clearInterval(elapsedTimer);
        button.disabled = false;
        button.textContent = "販売戦略を作る";
    }
});

document.getElementById("writer-interview-start").addEventListener("click", async () => {
    const button = document.getElementById("writer-interview-start");
    const status = document.getElementById("writer-interview-status");
    const payload = {
        theme: document.getElementById("writer-theme").value.trim(),
        audience: document.getElementById("writer-audience").value.trim(),
        sourceNotes: document.getElementById("writer-source-notes").value.trim()
    };
    if (!payload.theme || !payload.audience) {
        status.textContent = "テーマと想定読者を入力してください。";
        return;
    }
    if (writerInterviewQuestions.querySelector("textarea")
        && !window.confirm("質問を作り直すと、今の回答は消えます。続けますか？")) {
        return;
    }
    button.disabled = true;
    button.textContent = "質問を考えています...";
    status.textContent = "AIが質問を考えています。";
    try {
        const response = await fetch("/api/ai/writer/interview", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error(await response.text());
        const result = await response.json();
        if (result.errorCode) {
            throw new Error(`質問を作れませんでした。診断コード: ${result.errorCode}`);
        }
        const questions = result.questions ?? [];
        renderInterviewQuestions(questions);
        document.getElementById("writer-interview-remember").hidden = questions.length === 0;
        saveWriterDraft();
        status.textContent = questions.length === 0
            ? "記憶している事実だけで書けるため、今回は質問がありません。"
            : "答えられる範囲で入力してください。空欄のままでも下書きは作れます。";
    } catch (error) {
        status.textContent = error instanceof Error ? error.message : "質問を作れませんでした。";
        console.error(error);
    } finally {
        button.disabled = false;
        button.textContent = "AIに質問してもらう";
    }
});

document.getElementById("writer-generate").addEventListener("click", async () => {
    const button = document.getElementById("writer-generate");
    const status = document.getElementById("writer-status");
    const payload = {
        theme: document.getElementById("writer-theme").value.trim(),
        audience: document.getElementById("writer-audience").value.trim(),
        price: document.getElementById("writer-price").value.trim(),
        sourceNotes: document.getElementById("writer-source-notes").value.trim(),
        interviewNotes: buildInterviewNotes()
    };
    if (!payload.theme || !payload.audience || !payload.sourceNotes) {
        status.textContent = "テーマ・想定読者・伝えたい内容を入力してください。";
        return;
    }
    button.disabled = true;
    button.textContent = "ライターAIが執筆中...";
    status.textContent = "依頼を送っています。";
    try {
        const response = await fetch("/api/ai/writer/jobs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error(await response.text());
        const job = await response.json();
        if (job.errorCode) {
            throw new Error(`執筆を開始できませんでした。診断コード: ${job.errorCode}`);
        }
        watchWriterJob(job.id, Date.now());
    } catch (error) {
        status.textContent = error instanceof Error ? error.message : "執筆を開始できませんでした。";
        console.error(error);
        button.disabled = false;
        button.textContent = "記事の下書きを作る";
    }
});

document.getElementById("writer-copy").addEventListener("click", async () => {
    const fullArticle = [
        document.getElementById("writer-output-title").value,
        document.getElementById("writer-output-free").value,
        document.getElementById("writer-output-paid").value,
        "販売ページの説明",
        document.getElementById("writer-output-sales").value,
        "SNS投稿案",
        document.getElementById("writer-output-sns").value,
        "公開前の確認事項",
        document.getElementById("writer-output-review").value
    ].join("\n\n");
    const status = document.getElementById("writer-status");
    try {
        await navigator.clipboard.writeText(fullArticle);
        status.textContent = "記事と関連文章をコピーしました。";
    } catch (error) {
        status.textContent = "コピーできませんでした。文章を選択してコピーしてください。";
        console.error(error);
    }
});

// 画面で直した下書きを、元のAIの下書きとは別の1件としてサーバーに残す（AIは呼ばない）。
// 会話から承認した品質管理AI・営業AIも「直近の下書き」を使うので、この直した版が対象になる。
const writerSaveEditedLabel = "直した下書きを保存";

function collectEditedDraft() {
    const value = id => document.getElementById(id).value.trim();
    return {
        theme: value("writer-theme"),
        audience: value("writer-audience"),
        price: value("writer-price"),
        sourceNotes: value("writer-source-notes"),
        interviewNotes: buildInterviewNotes(),
        title: value("writer-output-title"),
        freeSection: value("writer-output-free"),
        paidSection: value("writer-output-paid"),
        salesDescription: value("writer-output-sales"),
        snsPost: value("writer-output-sns"),
        reviewNotes: value("writer-output-review")
    };
}

document.getElementById("writer-save-edited").addEventListener("click", async () => {
    const button = document.getElementById("writer-save-edited");
    const status = document.getElementById("writer-status");
    const payload = collectEditedDraft();
    const required = {
        theme: "記事のテーマ", audience: "想定読者", sourceNotes: "伝えたい内容",
        title: "タイトル", freeSection: "無料公開部分", paidSection: "有料部分", salesDescription: "販売ページの説明"
    };
    const missing = Object.entries(required).filter(([field]) => !payload[field]).map(([, label]) => label);
    if (missing.length > 0) {
        status.textContent = `${missing.join("・")}を入力してから保存してください。`;
        return;
    }
    button.disabled = true;
    button.textContent = "保存中...";
    try {
        const response = await fetch("/api/ai/writer/jobs/edited", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error(await response.text());
        const result = await response.json();
        if (result.errorCode) throw new Error(result.errorCode);
        saveWriterDraft();
        // 保存しているあいだに直した部分は、送った内容に入っていない。保存済みと見せない。
        const changedWhileSaving = JSON.stringify(collectEditedDraft()) !== JSON.stringify(payload);
        status.textContent = changedWhileSaving
            ? `送った時点の下書きを保存しました（下書き番号 ${result.id}）。保存中に直した部分はまだ保存していません。もう一度「${writerSaveEditedLabel}」を押してください。`
            : `直した下書きを保存しました（下書き番号 ${result.id}）。品質管理AIと営業AIはこの版を対象にします。元のAIの下書きはそのまま残っています。`;
    } catch (error) {
        status.textContent = "直した下書きを保存できませんでした。もう一度試してください。";
        console.error(error);
    } finally {
        button.disabled = false;
        button.textContent = writerSaveEditedLabel;
    }
});

document.getElementById("writer-quality-check").addEventListener("click", async () => {
    const button = document.getElementById("writer-quality-check");
    const status = document.getElementById("writer-status");
    const payload = {
        theme: document.getElementById("writer-theme").value.trim(),
        audience: document.getElementById("writer-audience").value.trim(),
        price: document.getElementById("writer-price").value.trim(),
        title: document.getElementById("writer-output-title").value.trim(),
        freeSection: document.getElementById("writer-output-free").value.trim(),
        paidSection: document.getElementById("writer-output-paid").value.trim(),
        salesDescription: document.getElementById("writer-output-sales").value.trim()
    };
    if (Object.entries(payload).some(([key, value]) => key !== "price" && !value)) {
        status.textContent = "記事の必須項目を入力してから品質を確認してください。";
        return;
    }
    // 下書きを書くときに渡した材料（空でもよい）。品質管理AIが、下書きが事実どおりかを照らし合わせる。
    payload.sourceNotes = document.getElementById("writer-source-notes").value.trim();
    payload.interviewNotes = buildInterviewNotes();
    button.disabled = true;
    button.textContent = "品質管理AIが確認中...";
    status.textContent = "差別化・購入価値・信頼性を確認しています。";
    try {
        const response = await fetch("/api/ai/writer/quality", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error(await response.text());
        const result = await response.json();
        if (result.errorCode) throw new Error(`品質を判定できませんでした。診断コード: ${result.errorCode}`);
        document.getElementById("writer-quality-score").textContent = `${result.score}点 / 100点`;
        document.getElementById("writer-quality-verdict").textContent = `判定：${result.verdict ?? ""}`;
        document.getElementById("writer-quality-strengths").textContent = result.strengths ?? "";
        document.getElementById("writer-quality-improvements").textContent = result.improvements ?? "";
        document.getElementById("writer-quality-questions").textContent = result.questions ?? "";
        document.getElementById("writer-quality-result").hidden = false;
        status.textContent = "品質判定が完了しました。改善後にもう一度確認できます。";
        document.getElementById("writer-quality-result").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
        status.textContent = error instanceof Error ? error.message : "品質を判定できませんでした。";
        console.error(error);
    } finally {
        button.disabled = false;
        button.textContent = "販売前の品質をチェック";
    }
});

function renderAiResponse(container, data) {
    const proposal = document.createElement("div");
    proposal.className = "ai-result";

    const heading = document.createElement("div");
    heading.className = "ai-result-heading";
    const title = document.createElement("h3");
    title.textContent = "⚔️ 登録前のタスク案";
    const badge = document.createElement("span");
    badge.textContent = "未登録";
    heading.append(title, badge);

    proposal.appendChild(heading);

    const hasNextTask = typeof data.nextTask === "string" && data.nextTask.trim() !== "";
    if (!hasNextTask) {
        const empty = document.createElement("p");
        empty.textContent = "まだタスク案はまとまっていません。続きを相談してから再度お試しください。";
        proposal.appendChild(empty);
        container.appendChild(proposal);
        return null;
    }

    const mission = document.createElement("div");
    mission.className = "ai-next-mission";
    const missionLabel = document.createElement("span");
    missionLabel.textContent = "⚔️ 次のタスク";
    const missionText = document.createElement("p");
    missionText.textContent = data.nextTask;
    mission.append(missionLabel, missionText);

    const footer = document.createElement("div");
    footer.className = "ai-result-footer";
    const meta = document.createElement("div");
    meta.className = "ai-result-meta";
    const priority = document.createElement("span");
    priority.className = `priority-badge priority-${priorityClass(data.priority)}`;
    priority.textContent = `優先度 ${data.priority}`;
    const agent = document.createElement("span");
    agent.className = "agent-badge";
    agent.textContent = `🤖 ${data.assignedAgent}`;
    meta.append(priority, agent);

    const approveButton = document.createElement("button");
    approveButton.id = "approve-task";
    approveButton.type = "button";
    approveButton.textContent = "⚔️ このタスクを登録";
    footer.append(meta, approveButton);
    proposal.append(mission, footer);
    container.appendChild(proposal);
    return approveButton;
}

function createInsightCard(icon, title, content, variant) {
    const card = document.createElement("article");
    card.className = `ai-insight-card ${variant}`;
    const heading = document.createElement("h4");
    heading.textContent = `${icon} ${title}`;
    const text = document.createElement("p");
    text.textContent = content ?? "記録がありません。";
    card.append(heading, text);
    return card;
}

function renderEmptyState(container, icon, title, description) {
    container.replaceChildren();
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const iconElement = document.createElement("span");
    iconElement.textContent = icon;
    const content = document.createElement("div");
    const heading = document.createElement("strong");
    heading.textContent = title;
    const text = document.createElement("p");
    text.textContent = description;
    content.append(heading, text);
    empty.append(iconElement, content);
    container.appendChild(empty);
}

navButtons.forEach(button => {
    button.addEventListener("click", () => showPage(button.dataset.page));
});

document.querySelectorAll("[data-open-page]").forEach(button => {
    button.addEventListener("click", () => showPage(button.dataset.openPage));
});

// クイックコマンドは、画面に出ている文字の入力欄（会話の欄）に文を入れるだけ。送るのは本人が送信を押したとき。
const talkCommandInput = document.getElementById("talk-command");
document.querySelectorAll(".quick-command").forEach(button => {
    button.addEventListener("click", () => {
        talkCommandInput.value = button.dataset.command;
        talkCommandInput.focus();
    });
});

const numberOptionSets = {
    amount: [
        ["1000", "1,000円"],
        ["3000", "3,000円"],
        ["5000", "5,000円"],
        ["10000", "10,000円"],
        ["30000", "30,000円"],
        ["50000", "50,000円"],
        ["100000", "100,000円"]
    ],
    time: [
        ["30", "30分"],
        ["60", "1時間"],
        ["90", "1時間30分"],
        ["120", "2時間"],
        ["180", "3時間"],
        ["240", "4時間"],
        ["480", "8時間"]
    ]
};

document.querySelectorAll("[data-number-options]").forEach(input => {
    const wrapper = document.createElement("div");
    wrapper.className = "number-picker";
    input.before(wrapper);
    wrapper.appendChild(input);

    const toggle = document.createElement("button");
    toggle.className = "number-picker-toggle";
    toggle.type = "button";
    toggle.textContent = "▼";
    toggle.setAttribute("aria-label", "候補を表示");
    toggle.setAttribute("aria-expanded", "false");

    const menu = document.createElement("div");
    menu.className = "number-picker-menu";
    menu.hidden = true;

    numberOptionSets[input.dataset.numberOptions].forEach(([value, label]) => {
        const option = document.createElement("button");
        option.type = "button";
        option.textContent = label;
        option.addEventListener("click", () => {
            input.value = value;
            menu.hidden = true;
            toggle.setAttribute("aria-expanded", "false");
            input.focus();
        });
        menu.appendChild(option);
    });

    toggle.addEventListener("click", () => {
        const willOpen = menu.hidden;
        document.querySelectorAll(".number-picker-menu").forEach(otherMenu => {
            otherMenu.hidden = true;
        });
        document.querySelectorAll(".number-picker-toggle").forEach(otherToggle => {
            otherToggle.setAttribute("aria-expanded", "false");
        });
        menu.hidden = !willOpen;
        toggle.setAttribute("aria-expanded", String(willOpen));
    });

    wrapper.append(toggle, menu);
});

document.addEventListener("click", event => {
    if (!event.target.closest(".number-picker")) {
        document.querySelectorAll(".number-picker-menu").forEach(menu => {
            menu.hidden = true;
        });
        document.querySelectorAll(".number-picker-toggle").forEach(toggle => {
            toggle.setAttribute("aria-expanded", "false");
        });
    }
});

revenueDate.valueAsDate = new Date();

commandButton.addEventListener("click", () => sendCommand());
document.getElementById("propose-task-button").addEventListener("click", () => sendCommand("propose"));
document.getElementById("continue-conversation-button").addEventListener("click", () => {
    talkCommandInput.scrollIntoView({ behavior: "smooth", block: "center" });
    talkCommandInput.focus({ preventScroll: true });
});

commandInput.addEventListener("keydown", event => {
    // 日本語入力の変換を確定する Enter では送らない（keyCode 229 は変換中の古いブラウザ向け）。
    if (event.key === "Enter" && !event.isComposing && event.keyCode !== 229) {
        sendCommand();
    }
});

document.getElementById("video-plan-button").addEventListener("click", () => {
    const topic = document.getElementById("video-topic").value.trim();
    const notes = document.getElementById("video-source-notes").value.trim();
    const platform = document.getElementById("video-platform").value;
    if (!topic) {
        document.getElementById("video-topic").focus();
        return;
    }
    const prompt = `制作AIとして、${platform}向け短尺動画の編集案を相談したい。テーマ：${topic}。素材・要望：${notes || "未指定"}。冒頭のフック、構成、短いナレーション案、画面に出す文字、編集手順、公開前の確認項目を具体的に示して。素材を実際に見ていないこと、需要や効果は未検証であることを明記して。動画の自動編集や投稿、タスク登録はしないで。`;
    if (prompt.length > 2000) {
        alert("入力が長すぎます。素材・要望を短くしてください。");
        return;
    }
    commandInput.value = prompt;
    showPage("command");
    sendCommand();
});

let videoPreviewUrl = null;
document.getElementById("video-file").addEventListener("change", event => {
    const file = event.target.files[0];
    const result = document.getElementById("video-check-result");
    if (videoPreviewUrl) {
        URL.revokeObjectURL(videoPreviewUrl);
        videoPreviewUrl = null;
    }
    result.replaceChildren();
    if (!file) return;
    result.textContent = "動画情報を確認中...";
    videoPreviewUrl = URL.createObjectURL(file);
    const preview = document.createElement("video");
    preview.preload = "metadata";
    preview.src = videoPreviewUrl;
    preview.onloadedmetadata = () => {
        const seconds = Math.round(preview.duration);
        const portrait = preview.videoHeight > preview.videoWidth;
        const ratio = preview.videoWidth / preview.videoHeight;
        const closeToNineSixteen = portrait && Math.abs(ratio - 9 / 16) < 0.03;
        result.replaceChildren();
        const lines = [
            `ファイル：${file.name}（${(file.size / 1024 / 1024).toFixed(1)} MB）`,
            `画面：${preview.videoWidth} × ${preview.videoHeight} — ${closeToNineSixteen ? "縦型9:16に近い" : "縦型9:16ではない可能性があります"}`,
            `長さ：${seconds}秒 — ${seconds > 0 && seconds <= 60 ? "短尺" : "公開先の長さ条件を確認してください"}`,
            "確認待ち：音声・字幕・事実・素材の権利・最後の呼びかけ"
        ];
        lines.forEach(line => {
            const paragraph = document.createElement("p");
            paragraph.textContent = line;
            result.appendChild(paragraph);
        });
        preview.removeAttribute("src");
        preview.load();
    };
    preview.onerror = () => {
        result.textContent = "この動画形式の情報をブラウザで読み取れませんでした。PCの動画編集ソフトで確認してください。";
    };
});

revenueForm.addEventListener("submit", async event => {
    event.preventDefault();

    const saveButton = document.getElementById("save-revenue");
    const message = document.getElementById("revenue-message");
    const taskValue = document.getElementById("revenue-task").value;

    const payload = {
        taskId: taskValue === "" ? null : Number(taskValue),
        description: document.getElementById("revenue-description").value.trim(),
        revenue: Number(document.getElementById("revenue-amount").value || 0),
        expense: Number(document.getElementById("expense-amount").value || 0),
        workMinutes: Number(document.getElementById("work-minutes").value || 0),
        occurredOn: revenueDate.value,
        notes: document.getElementById("revenue-notes").value.trim()
    };

    saveButton.disabled = true;
    message.textContent = "記録中...";

    try {
        const response = await fetch("/api/revenue", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            throw new Error(await response.text());
        }

        revenueForm.reset();
        revenueDate.valueAsDate = new Date();
        document.getElementById("revenue-amount").value = "";
        document.getElementById("expense-amount").value = "";
        document.getElementById("work-minutes").value = "";
        message.textContent = "✅ 実績を記録しました。";
        await Promise.all([
            loadRevenueDashboard(),
            loadOpportunities()
        ]);
    } catch (error) {
        message.textContent = "収益記録の登録に失敗しました。";
        console.error(error);
    } finally {
        saveButton.disabled = false;
    }
});

opportunityForm.addEventListener("submit", async event => {
    event.preventDefault();
    const button = document.getElementById("save-opportunity");
    const message = document.getElementById("opportunity-message");
    const payload = {
        title: document.getElementById("opportunity-title").value.trim(),
        opportunityType: document.getElementById("opportunity-type").value,
        expectedRevenue: Number(document.getElementById("opportunity-revenue").value || 0),
        estimatedMinutes: Number(document.getElementById("opportunity-minutes").value || 0),
        riskLevel: document.getElementById("opportunity-risk").value,
        notes: document.getElementById("opportunity-notes").value.trim()
    };

    button.disabled = true;
    message.textContent = "登録中...";
    try {
        const response = await fetch("/api/opportunities", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        if (!response.ok) {
            throw new Error(await response.text());
        }
        opportunityForm.reset();
        document.getElementById("opportunity-revenue").value = "";
        document.getElementById("opportunity-minutes").value = "";
        message.textContent = "✅ 収益機会を登録しました。";
        await loadOpportunities();
    } catch (error) {
        message.textContent = "収益機会の登録に失敗しました。";
        console.error(error);
    } finally {
        button.disabled = false;
    }
});

// ===== 書き方の決まり（タスク管理画面） =====
// 本人のダメ出しやAIの指摘を、次の下書きで守る決まりとして残す。消さずに、使わない決まりは無効にする。
// 失敗はサーバーが失敗の状態と {error, errorCode} で返す。読めなかったときは「決まりがない」とは出さない。
const writingRulesList = document.getElementById("writing-rules-list");
const writingRulesStatus = document.getElementById("writing-rules-status");
const WRITING_RULE_TARGETS = ["共通", "note記事", "SNS投稿"];

// 失敗の応答から、画面に出す文を作る。JSON でなくても解析エラーにしない。
async function writingRuleErrorMessage(response) {
    const text = await response.text().catch(() => "");
    try {
        const body = JSON.parse(text);
        if (body && typeof body.error === "string") return body.error;
    } catch (error) {
        // JSON でない失敗（古いサーバー・途中の中継など）。
    }
    return `保存先の応答が正しくありませんでした（HTTP ${response.status}）。`;
}

async function writingRuleRequest(url, method, body) {
    const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
    });
    if (!response.ok) throw new Error(await writingRuleErrorMessage(response));
}

async function loadWritingRules() {
    if (!writingRulesList) return;
    try {
        const response = await fetch("/api/writing-rules");
        if (!response.ok) throw new Error(await writingRuleErrorMessage(response));
        const rules = await response.json();
        if (!Array.isArray(rules)) throw new Error("決まりの一覧の形が正しくありませんでした。");
        renderWritingRules(rules);
    } catch (error) {
        writingRulesList.replaceChildren();
        const failed = document.createElement("p");
        failed.className = "writing-rules-empty is-error";
        failed.textContent = "書き方の決まりを読み込めませんでした。";
        writingRulesList.appendChild(failed);
        console.error(error);
    }
}

function renderWritingRules(rules) {
    writingRulesList.replaceChildren();
    if (rules.length === 0) {
        const empty = document.createElement("p");
        empty.className = "writing-rules-empty";
        empty.textContent = "まだ決まりはありません。ダメ出しやAIの指摘を受けたら、ここに残してください。";
        writingRulesList.appendChild(empty);
        return;
    }
    rules.forEach(rule => writingRulesList.appendChild(writingRuleCard(rule)));
}

function writingRuleCard(rule) {
    const card = document.createElement("article");
    card.className = "writing-rule";
    card.dataset.ruleId = String(rule.id);
    card.classList.toggle("is-inactive", !rule.active);

    const badges = document.createElement("div");
    badges.className = "writing-rule-badges";
    const target = document.createElement("span");
    target.className = "writing-rule-badge";
    target.textContent = rule.target;
    const source = document.createElement("span");
    source.className = "writing-rule-badge is-source";
    source.textContent = rule.source === "AIの指摘" ? "AIの指摘" : "本人のダメ出し";
    badges.append(target, source);
    if (!rule.active) {
        const off = document.createElement("span");
        off.className = "writing-rule-badge is-off";
        off.textContent = "無効";
        badges.appendChild(off);
    }

    const text = document.createElement("p");
    text.className = "writing-rule-text";
    text.textContent = rule.rule;
    card.append(badges, text);

    if (rule.reason) {
        const reason = document.createElement("p");
        reason.className = "writing-rule-reason";
        reason.textContent = `きっかけ：${rule.reason}`;
        card.appendChild(reason);
    }

    const actions = document.createElement("div");
    actions.className = "writing-rule-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "secondary-button";
    edit.textContent = "✎ 編集";
    edit.addEventListener("click", () => openWritingRuleEditor(card, rule));
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "secondary-button";
    toggle.textContent = rule.active ? "無効にする" : "有効に戻す";
    toggle.addEventListener("click", async () => {
        toggle.disabled = true;
        try {
            await writingRuleRequest(`/api/writing-rules/${rule.id}/active`, "PUT", { active: !rule.active });
            writingRulesStatus.textContent = rule.active ? "決まりを無効にしました。" : "決まりを有効に戻しました。";
            await loadWritingRules();
        } catch (error) {
            writingRulesStatus.textContent = error.message;
            toggle.disabled = false;
            console.error(error);
        }
    });
    actions.append(edit, toggle);
    card.appendChild(actions);
    return card;
}

function openWritingRuleEditor(card, rule) {
    if (card.querySelector(".writing-rule-edit")) return;
    const form = document.createElement("form");
    form.className = "writing-rule-edit writing-rules-form";

    const targetLabel = document.createElement("label");
    targetLabel.textContent = "対象";
    const target = document.createElement("select");
    WRITING_RULE_TARGETS.forEach(value => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value;
        target.appendChild(option);
    });
    target.value = rule.target;
    targetLabel.appendChild(target);

    const ruleLabel = document.createElement("label");
    ruleLabel.textContent = "決まり";
    const ruleText = document.createElement("textarea");
    ruleText.rows = 2;
    ruleText.maxLength = 500;
    ruleText.value = rule.rule;
    ruleLabel.appendChild(ruleText);

    const reasonLabel = document.createElement("label");
    reasonLabel.textContent = "きっかけ（任意）";
    const reason = document.createElement("textarea");
    reason.rows = 2;
    reason.maxLength = 1000;
    reason.value = rule.reason ?? "";
    reasonLabel.appendChild(reason);

    const buttons = document.createElement("div");
    buttons.className = "writing-rule-actions";
    const save = document.createElement("button");
    save.type = "submit";
    save.textContent = "保存する";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "secondary-button";
    cancel.textContent = "やめる";
    cancel.addEventListener("click", () => form.remove());
    buttons.append(save, cancel);

    form.append(targetLabel, ruleLabel, reasonLabel, buttons);
    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (!ruleText.value.trim()) {
            writingRulesStatus.textContent = "決まりを入力してください。";
            return;
        }
        if (save.disabled) return;   // 保存を待っている間は、二重に送らない
        save.disabled = true;
        try {
            await writingRuleRequest(`/api/writing-rules/${rule.id}`, "PUT",
                { target: target.value, rule: ruleText.value.trim(), reason: reason.value.trim() });
            writingRulesStatus.textContent = "決まりを直しました。";
            await loadWritingRules();
        } catch (error) {
            // 失敗したときは、入力した内容を残す。
            writingRulesStatus.textContent = error.message;
            save.disabled = false;
            console.error(error);
        }
    });
    card.appendChild(form);
    ruleText.focus();
}

document.getElementById("writing-rule-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const button = document.getElementById("writing-rule-add");
    const ruleText = document.getElementById("writing-rule-text");
    const reason = document.getElementById("writing-rule-reason");
    if (!ruleText.value.trim()) {
        writingRulesStatus.textContent = "決まりを入力してください。";
        return;
    }
    if (button.disabled) return;   // 保存を待っている間は、二重に追加しない
    button.disabled = true;
    try {
        await writingRuleRequest("/api/writing-rules", "POST", {
            target: document.getElementById("writing-rule-target").value,
            rule: ruleText.value.trim(),
            reason: reason.value.trim(),
            source: document.getElementById("writing-rule-source").value
        });
        ruleText.value = "";
        reason.value = "";
        writingRulesStatus.textContent = "決まりに追加しました。";
        await loadWritingRules();
    } catch (error) {
        // 失敗したときは、入力した内容を残す。自動でやり直さない。
        writingRulesStatus.textContent = error.message;
        console.error(error);
    } finally {
        button.disabled = false;
    }
});

loadWritingRules();
