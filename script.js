// ==========================================
// 定数・グローバル変数
// ==========================================

const SHEET_ID = "1e75XQbeuG4gsO7vO94-_t4qJVDsCvpHtlXWWoaEZ53c";

const TRUE_FALSE_CSV_URL =
    `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=TrueFalse`;

const MULTIPLE_CHOICE_CSV_URL =
    `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=MultipleChoice`;

const gachaData = {
    N: 6,
    R: 5,
    SR: 11,
    SSR: 16,
    UR: 5,
    LR: 5
};

let quizType = "truefalse";
let allQuestions = [];
let pool = [];
let current = null;
let answered = false;
let currentChance = "normal";

let tickets = JSON.parse(localStorage.getItem("gachaTickets") || `{
    "normal": 0,
    "special": 0,
    "ultra": 0
}`);

let score = JSON.parse(
    localStorage.getItem("takkenScore") || '{"correct":0,"wrong":0}'
);

let review = JSON.parse(
    localStorage.getItem("takkenReview") || "[]"
);

// ==========================================
// データ管理関数
// ==========================================

function saveTickets() {
    localStorage.setItem("gachaTickets", JSON.stringify(tickets));
    updateTicketUI();
}

function save() {
    localStorage.setItem("takkenScore", JSON.stringify(score));
    localStorage.setItem("takkenReview", JSON.stringify(review));
    updateStats();
}



// ==========================================
// UI更新関数
// ==========================================

function updateTicketUI() {
    document.getElementById("normalTicketCount").textContent = tickets.normal;
    document.getElementById("specialTicketCount").textContent = tickets.special;
    document.getElementById("ultraTicketCount").textContent = tickets.ultra;
}

function updateStats() {
    document.getElementById("reviewCount").textContent = review.length;
}

function renderAnswerButtons() {
    const area = document.getElementById("answerButtons");
    area.innerHTML = "";

    if (current.type === "choice") {
        current.choices.forEach((text, index) => {
            const btn = document.createElement("button");
            btn.className = "choiceBtn";
            btn.textContent = `${index + 1}. ${text}`;
            btn.onclick = () => answer(String(index + 1));
            area.appendChild(btn);
        });
    } else {
        area.innerHTML = `
      <button onclick="answer('TRUE')">○ TRUE</button>
      <button onclick="answer('FALSE')">× FALSE</button>
    `;
    }
}

function disableAnswerButtons() {
    document.querySelectorAll("#answerButtons button").forEach(btn => {
        btn.disabled = true;
    });
}

// ==========================================
// クイズロード関数
// ==========================================

function loadByQuizType() {
    quizType = document.getElementById("quizType").value;
    loadFromUrl();
}

async function loadFromUrl() {
    const url = quizType === "choice"
        ? MULTIPLE_CHOICE_CSV_URL
        : TRUE_FALSE_CSV_URL;

    try {
        console.log("CSVを読み込み中です。待つくらいできますよね〜？♡");
        const res = await fetch(url);
        const text = await res.text();
        loadCSVText(text);
    } catch (e) {
        console.log("読み込み失敗です〜。共有設定かURLを見直してくださいね♡");
        document.getElementById("meta").textContent = "読み込み失敗";
        document.getElementById("question").textContent =
            "問題を読み込めませんでした。スプレッドシートの共有設定を確認してください。";
    }
}

function parseCSV(text) {
    const rows = [];
    let row = [], cell = "", inQuote = false;

    for (let i = 0; i < text.length; i++) {
        const c = text[i], n = text[i + 1];
        if (c === '"' && inQuote && n === '"') { cell += '"'; i++; }
        else if (c === '"') { inQuote = !inQuote; }
        else if (c === "," && !inQuote) { row.push(cell); cell = ""; }
        else if ((c === "\n" || c === "\r") && !inQuote) {
            if (c === "\r" && n === "\n") i++;
            row.push(cell); rows.push(row); row = []; cell = "";
        } else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }

    const header = rows.shift().map(h => h.trim());
    return rows.map(r => {
        const obj = {};
        header.forEach((h, i) => obj[h] = r[i] ?? "");
        return obj;
    });
}

function loadCSVText(text) {
    console.log(text.slice(0, 300));
    const raw = parseCSV(text);

    allQuestions = raw.map(obj => {
        if (quizType === "choice") {
            return {
                id: "choice-" + obj.number,
                number: obj.number,
                category: obj.q_category,
                question: obj.question,
                type: "choice",
                choices: [obj.choice1, obj.choice2, obj.choice3, obj.choice4],
                correct: String(obj.correct_answer).trim(),
                explanation: obj.explanation
            };
        }

        return {
            id: "tf-" + obj.number,
            number: obj.number,
            category: obj.q_category,
            question: obj.question,
            type: "truefalse",
            correct: String(obj.correct_answer).trim().toUpperCase(),
            explanation: obj.explanation
        };
    }).filter(q => {
        if (!q.question) return false;
        if (q.type === "choice") return ["1", "2", "3", "4"].includes(q.correct);
        return q.correct === "TRUE" || q.correct === "FALSE";
    });

    if (!allQuestions.length) {
        document.getElementById("meta").textContent = "問題読み込み失敗";
        document.getElementById("question").textContent =
            "CSVは取得できましたが、問題として読み込めませんでした。列名やTRUE/FALSE、correct_answerを確認してください。";
        console.log("CSV raw:", raw);
        return;
    }

    const categories = [...new Set(allQuestions.map(q => q.category).filter(Boolean))];
    document.getElementById("category").innerHTML =
        '<option value="ALL">全分野</option>' +
        categories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");

    // 問題リセット時に復習数もリセット
    review = [];
    save();

    console.log(`${allQuestions.length}問読み込みました。まあまあ使えますね、ご主人様♡`);
    startNormal();
}

// ==========================================
// クイズ実行関数
// ==========================================

function startNormal() {
    document.getElementById("mode").textContent =
        quizType === "choice" ? "四択 通常モード" : "○× 通常モード";

    const cat = document.getElementById("category").value;
    pool = allQuestions.filter(q => cat === "ALL" || q.category === cat);
    nextQuestion();
}

function startReview() {
    inReviewMode = true;
    document.getElementById("mode").textContent =
        quizType === "choice" ? "四択 復習モード" : "○× 復習モード";

    pool = review
        .map(id => allQuestions.find(q => q.id === id))
        .filter(Boolean);

    if (!pool.length) {
        console.log("復習する問題がありません。ちっ、ちょっと優秀じゃないですか♡");
        inReviewMode = false;
        return;
    }
    nextQuestion();
}

let inReviewMode = false;

function startNormalFromCategory() {
    // 復習モード中は分野選択を無視（復習を継続）
    if (inReviewMode) return;
    
    inReviewMode = false;
    startNormal();
}

function nextQuestion() {
    if (!pool.length) {
        document.getElementById("question").textContent = "問題がありません";
        return;
    }

    answered = false;
    current = pool[Math.floor(Math.random() * pool.length)];
    
    document.getElementById("meta").textContent = `${current.number}番`;
    document.getElementById("question").textContent = current.question;
    document.getElementById("result").textContent = "";
    document.getElementById("explanation").classList.add("hidden");
    document.getElementById("nextBtn").style.display = "none";

    currentChance = decideChance();

    if (currentChance === "ultra") {
        document.getElementById("mode").textContent = "🌈 ウルトラチャンス！";
    } else if (currentChance === "special") {
        document.getElementById("mode").textContent = "✨ スペシャルチャンス！";
    } else {
        document.getElementById("mode").textContent =
            quizType === "choice" ? "四択 通常モード" : "○× 通常モード";
    }

    renderAnswerButtons();
    console.log("ほらほら、答えを選んでくださいな♡");
}

function answer(choice) {
    if (answered) return;
    if (!current) return console.log("まだ問題がありませんよ〜。先に読み込んでください♡");

    answered = true;
    disableAnswerButtons();

    const ok = current.type === "choice"
        ? String(choice) === String(current.correct)
        : choice === current.correct;

    const result = document.getElementById("result");
    result.textContent = ok ? "正解！" : "不正解！";
    result.className = "result " + (ok ? "ok" : "ng");

    const exp = document.getElementById("explanation");
    exp.textContent = "解説：\n" + current.explanation;
    exp.classList.remove("hidden");

    if (ok) {
        score.correct++;
        review = review.filter(id => id !== current.id);

        if (currentChance === "ultra") {
            tickets.ultra++;
        } else if (currentChance === "special") {
            tickets.special++;
        } else {
            tickets.normal++;
        }

        saveTickets();
    } else {
        score.wrong++;
        if (!review.includes(current.id)) review.push(current.id);
    }

    save();
    document.getElementById("nextBtn").style.display = "inline-block";
}

// ==========================================
// ガチャ機能
// ==========================================

function decideChance() {
    const r = Math.random() * 100;

    if (r < 0.1) return "ultra";
    if (r < 10.1) return "special";
    return "normal";
}

function rollNormal() {
    const r = Math.random() * 100;
    if (r < 50) return "N";
    if (r < 80) return "R";
    if (r < 95) return "SR";
    if (r < 98) return "SSR";
    if (r < 99.5) return "UR";
    return "LR";
}

function rollSpecial() {
    const r = Math.random() * 100;
    if (r < 75) return "SR";
    if (r < 95) return "SSR";
    if (r < 99) return "UR";
    return "LR";
}

function rollUltra() {
    const r = Math.random() * 100;
    if (r < 90) return "UR";
    return "LR";
}

function drawGacha(type) {
    if (tickets[type] <= 0) {
        document.getElementById("result").textContent = "チケットがありません";
        return;
    }

    // ガチャボタンを無効化
    const gachaButtons = document.querySelectorAll("button[onclick^='drawGacha']");
    gachaButtons.forEach(btn => btn.disabled = true);

    tickets[type]--;

    let rarity =
        type === "normal" ? rollNormal() :
            type === "special" ? rollSpecial() :
                rollUltra();

    const count = gachaData[rarity];
    const finalNum = Math.floor(Math.random() * count) + 1;
    const finalPath = `${rarity}/${String(finalNum).padStart(3, "0")}.jpg`;

    document.getElementById("rewardVideo").style.display = "none";

    const img = document.getElementById("rewardImage");
    const panel = document.querySelector(".rewardPanel");
    const resultEl = document.getElementById("result");

    // 背景色とエフェクトをリセット
    panel.className = "rewardPanel inlineReward";
    img.className = "rewardImage";
    resultEl.className = "result";

    // アニメーション開始
    img.style.display = "none";
    resultEl.textContent = "...";

    // スロット風演出：複数の画像を高速で流す
    setTimeout(() => {
        img.style.display = "block";
        
        // スロット演出用の画像リストを作成
        const slotImages = [];
        for (let i = 0; i < 20; i++) {
            const randomNum = Math.floor(Math.random() * count) + 1;
            slotImages.push(`${rarity}/${String(randomNum).padStart(3, "0")}.jpg`);
        }
        
        // 最後に当選画像を追加
        slotImages.push(finalPath);

        let index = 0;
        let speed = 50; // 初期スピード（ミリ秒）

        const slotInterval = setInterval(() => {
            img.src = slotImages[index];
            index++;

            // スロット演出が終わったら停止
            if (index >= slotImages.length) {
                clearInterval(slotInterval);
                
                // レアリティ別背景色とキラキラエフェクト
                panel.classList.add(`rarity-${rarity}`);
                
                // SR以上のみキラキラエフェクト表示
                if (["SR", "SSR", "UR", "LR"].includes(rarity)) {
                    panel.classList.add("sparkling");
                    resultEl.classList.add("result-large");
                }
                
                resultEl.textContent = "";
                
                // ボタン有効化（1秒後）
                setTimeout(() => {
                    saveTickets();
                    gachaButtons.forEach(btn => btn.disabled = false);
                }, 1000);
            } else if (index > 10) {
                // 途中から速度を落とす
                speed = 100 + (index - 10) * 30;
            }
        }, speed);
    }, 100);
}

// ==========================================
// ユーティリティ関数
// ==========================================

function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, m => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[m]));
}

// ==========================================
// 初期化処理
// ==========================================

updateStats();
updateTicketUI();
loadByQuizType();
