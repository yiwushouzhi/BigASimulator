(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const $ = (id) => document.getElementById(id);
  const ui = {
    shell: $("gameShell"), hud: $("hud"), timeChip: $("timeChip"),
    logic: $("logicStat"), empathy: $("empathyStat"), creativity: $("creativityStat"),
    hearts: $("hearts"), toast: $("toast"), hint: $("interactHint"),
    missionLabel: $("missionLabel"), missionText: $("missionText"),
    missionIcon: $("missionIcon"), missionProgress: $("missionProgress"),
    controlDeck: $("controlDeck"), actionButton: $("actionButton"),
    skillButton: $("skillButton"), skillLabel: $("skillLabel"), skillKey: $("skillKey"),
    deckNote: $("deckNote"), dialog: $("dialogLayer"), puzzle: $("puzzleLayer"),
    puzzleCard: $("puzzleCard"), speakerName: $("speakerName"), speakerRole: $("speakerRole"),
    dialogText: $("dialogText"), dialogNext: $("dialogNext"), dialogChoices: $("dialogChoices"),
    portrait: $("portraitCanvas"), start: $("startScreen"), summary: $("summaryScreen"),
    night: $("nightScreen"), gameover: $("gameoverScreen"), win: $("winScreen"), help: $("helpScreen")
  };

  const screens = [ui.start, ui.dialog, ui.puzzle, ui.summary, ui.night, ui.gameover, ui.win, ui.help];
  const keys = { up: false, down: false, left: false, right: false };
  const directionKeys = {
    ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down",
    ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right"
  };
  const beaconPositions = {
    logic: { x: 40, y: 96 },
    expression: { x: 334, y: 112 },
    creativity: { x: 42, y: 198 }
  };
  const designNames = { rocket: "火箭图书馆", tree: "树屋教室", slide: "滑梯食堂" };
  const desks = [
    { x: 82, y: 79, w: 51, h: 21 }, { x: 167, y: 79, w: 51, h: 21 }, { x: 252, y: 79, w: 51, h: 21 },
    { x: 82, y: 128, w: 51, h: 21 }, { x: 167, y: 128, w: 51, h: 21 }, { x: 252, y: 128, w: 51, h: 21 },
    { x: 82, y: 177, w: 51, h: 21 }, { x: 252, y: 177, w: 51, h: 21 }
  ];

  function freshState() {
    return {
      phase: "title", elapsed: 0, modal: false, nearest: null,
      player: { x: 192, y: 215, dir: "up", step: 0 },
      stats: { logic: 0, empathy: 0, creativity: 0 },
      quest: {
        metTeacher: false, talkedTang: false, hasPaper: false,
        helpedTang: false, mathDone: false, design: "rocket", response: "together", bond: 0
      },
      hearts: 3, beacons: { logic: false, expression: false, creativity: false },
      beaconColor: "#ffd35a", enemies: [], particles: [],
      skillCooldown: 0, invulnerable: 0, shake: 0, flash: 0,
      burst: null, greeting: null, helpWasModal: false
    };
  }

  let state = freshState();
  let dialogue = null;
  let toastTimer = null;
  let previousTime = 0;
  let soundEnabled = true;
  let audioContext = null;
  let lastCooldownLabel = "";

  try {
    soundEnabled = localStorage.getItem("school-demo-sound") !== "off";
  } catch (_) {
    soundEnabled = true;
  }
  $("soundButton").setAttribute("aria-pressed", String(soundEnabled));

  function initAudio() {
    if (!soundEnabled) return;
    if (!audioContext) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) audioContext = new AudioCtx();
    }
    if (audioContext?.state === "suspended") audioContext.resume();
  }

  function tone(frequency, duration, type = "square", volume = 0.035, delay = 0) {
    if (!soundEnabled) return;
    initAudio();
    if (!audioContext) return;
    const start = audioContext.currentTime + delay;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(start);
    oscillator.stop(start + duration);
  }

  function sfx(name) {
    const sounds = {
      click: [[440, .05, "square", .025, 0]],
      talk: [[330, .035, "square", .018, 0], [390, .035, "square", .015, .045]],
      collect: [[523, .08, "square", .035, 0], [659, .08, "square", .035, .08], [784, .14, "square", .03, .16]],
      correct: [[523, .07, "square", .03, 0], [659, .07, "square", .03, .07], [880, .18, "triangle", .04, .14]],
      wrong: [[180, .1, "sawtooth", .025, 0], [145, .15, "sawtooth", .02, .09]],
      hit: [[120, .16, "sawtooth", .05, 0]],
      burst: [[240, .08, "square", .025, 0], [480, .13, "triangle", .04, .06], [720, .15, "triangle", .03, .13]],
      dream: [[220, .2, "sine", .035, 0], [330, .25, "sine", .03, .16], [495, .35, "sine", .025, .35]],
      win: [[523, .12, "square", .025, 0], [659, .12, "square", .025, .12], [784, .12, "square", .025, .24], [1047, .42, "triangle", .04, .36]]
    };
    (sounds[name] || []).forEach((args) => tone(...args));
  }

  function clearKeys() {
    Object.keys(keys).forEach((key) => { keys[key] = false; });
    document.querySelectorAll(".dpad-button").forEach((button) => button.classList.remove("is-pressed"));
  }

  function canControl() {
    return (state.phase === "day" || state.phase === "night") && !state.modal;
  }

  function hideScreens() {
    screens.forEach((screen) => screen.classList.add("hidden"));
  }

  function setPhase(phase) {
    state.phase = phase;
    const visualPhase = ["nightIntro", "gameover"].includes(phase) ? "night" : phase === "summary" ? "day" : phase;
    ui.shell.dataset.phase = visualPhase;
    updateUI();
  }

  function updateUI() {
    ui.logic.textContent = state.stats.logic;
    ui.empathy.textContent = state.stats.empathy;
    ui.creativity.textContent = state.stats.creativity;
    ui.hud.classList.toggle("hidden", state.phase === "title");
    ui.controlDeck.classList.toggle("is-disabled", !canControl());
    ui.actionButton.setAttribute("aria-disabled", String(!canControl()));
    ui.skillButton.setAttribute("aria-disabled", String(!canControl()));
    ui.skillLabel.textContent = state.phase === "night" ? "想象" : "招呼";
    ui.skillKey.textContent = "SPACE";
    lastCooldownLabel = "";

    const q = state.quest;
    const completed = Number(q.helpedTang) + Number(q.mathDone);
    ui.missionProgress.classList.add("hidden");

    if (state.phase === "title") {
      ui.timeChip.textContent = "星期一 · 08:10";
      ui.missionLabel.textContent = "TODAY · 未来校园";
      ui.missionText.textContent = "新的一天，从背上书包开始。";
      ui.missionIcon.textContent = "!";
      ui.deckNote.textContent = "跟着感叹号走";
    } else if (state.phase === "day") {
      ui.timeChip.innerHTML = '<span class="sun-dot"></span>星期一 · 08:10';
      ui.missionLabel.textContent = "DAY 01 · 未来校园";
      ui.missionIcon.textContent = completed === 2 ? "✓" : "!";
      if (!q.metTeacher) {
        ui.missionText.textContent = "和讲台旁的许老师交谈。";
      } else if (completed < 2) {
        ui.missionText.textContent = "帮助唐果，并解开黑板上的比例题。";
        ui.missionProgress.textContent = `${completed}/2`;
        ui.missionProgress.classList.remove("hidden");
      } else {
        ui.missionText.textContent = "任务完成！回去找许老师。";
      }
      ui.deckNote.textContent = "靠近目标再互动";
    } else if (state.phase === "summary") {
      ui.timeChip.textContent = "星期一 · 17:20";
      ui.missionLabel.textContent = "成长手册 · 今日完成";
      ui.missionText.textContent = "知识、朋友，还有一点不一样。";
      ui.missionIcon.textContent = "✓";
    } else if (["nightIntro", "night", "gameover"].includes(state.phase)) {
      ui.timeChip.innerHTML = '<span class="sun-dot"></span>梦境 · 23:59';
      ui.missionLabel.textContent = "NIGHT 01 · 标准城";
      const count = Object.values(state.beacons).filter(Boolean).length;
      ui.missionText.textContent = count === 3 ? "灯塔已亮起，去面对标准钟。" : "点亮逻辑、表达与创造灯塔。";
      ui.missionProgress.textContent = `${count}/3`;
      ui.missionProgress.classList.remove("hidden");
      ui.missionIcon.textContent = count === 3 ? "★" : "☾";
      ui.deckNote.textContent = "停下能藏身，想象能驱赶";
      renderHearts();
    } else if (state.phase === "win") {
      ui.missionLabel.textContent = "DAY 01 · 明天见";
      ui.missionText.textContent = "你让标准城多了一扇不同的窗。";
      ui.missionIcon.textContent = "★";
    }
  }

  function renderHearts() {
    ui.hearts.innerHTML = "";
    for (let i = 0; i < 3; i += 1) {
      const heart = document.createElement("span");
      heart.className = `pixel-heart${i >= state.hearts ? " is-empty" : ""}`;
      ui.hearts.appendChild(heart);
    }
  }

  function showToast(message, duration = 2200) {
    clearTimeout(toastTimer);
    ui.toast.textContent = message;
    ui.toast.classList.remove("hidden");
    toastTimer = setTimeout(() => ui.toast.classList.add("hidden"), duration);
  }

  function startDay() {
    state = freshState();
    hideScreens();
    clearKeys();
    setPhase("day");
    sfx("collect");
    showToast("新的一天，先去找讲台旁的许老师。", 2600);
  }

  function returnToTitle() {
    state = freshState();
    hideScreens();
    clearKeys();
    ui.start.classList.remove("hidden");
    setPhase("title");
  }

  function showSummary() {
    setPhase("summary");
    ui.summary.classList.remove("hidden");
    $("summaryLogic").textContent = `+${state.stats.logic}`;
    $("summaryEmpathy").textContent = `+${state.stats.empathy}`;
    $("summaryCreativity").textContent = `+${state.stats.creativity}`;
    $("summaryText").textContent = `唐果在手册上画了一颗星星：“明天也要一起做${designNames[state.quest.design]}！”`;
    $("modelPreview").innerHTML = '<div class="pixel-model"><i class="model-base"></i><i class="model-building"></i><i class="model-roof"></i><i class="model-wing model-wing--left"></i><i class="model-wing model-wing--right"></i></div>';
    sfx("correct");
  }

  function resetNight(resetBeacons) {
    state.player = { x: 192, y: 215, dir: "up", step: 0 };
    state.hearts = 3;
    state.skillCooldown = 0;
    state.invulnerable = 5;
    state.burst = null;
    state.enemies = makeEnemies();
    state.particles = [];
    if (resetBeacons) {
      state.beacons = { logic: false, expression: false, creativity: false };
      state.beaconColor = "#ffd35a";
    }
    renderHearts();
  }

  function makeEnemies() {
    return [
      { x: 285, y: 166, homeX: 285, homeY: 166, speed: 14, stunned: 0, phase: 0 },
      { x: 124, y: 111, homeX: 124, homeY: 111, speed: 16, stunned: 0, phase: 2 },
      { x: 315, y: 64, homeX: 315, homeY: 64, speed: 12, stunned: 0, phase: 4 }
    ];
  }

  function showNightIntro() {
    ui.summary.classList.add("hidden");
    resetNight(true);
    setPhase("nightIntro");
    ui.night.classList.remove("hidden");
    sfx("dream");
  }

  function enterNight() {
    ui.night.classList.add("hidden");
    state.modal = false;
    setPhase("night");
    showToast("红叉鸦只追移动的身影。停下可藏身，想象力能驱赶它们。", 3200);
  }

  function gameOver() {
    clearKeys();
    setPhase("gameover");
    ui.gameover.classList.remove("hidden");
    sfx("wrong");
  }

  function retryNight() {
    ui.gameover.classList.add("hidden");
    resetNight(false);
    setPhase("night");
    showToast("已点亮的灯塔还在。再试一次！");
  }

  function winGame() {
    clearKeys();
    setPhase("win");
    ui.win.classList.remove("hidden");
    sfx("win");
  }

  function drawPortrait(who) {
    const p = ui.portrait.getContext("2d");
    p.imageSmoothingEnabled = false;
    p.clearRect(0, 0, 48, 48);
    const palettes = {
      player: ["#8bcbd2", "#3b2b35", "#ed6a5a"],
      tang: ["#b7dfbd", "#563549", "#69c5a5"],
      teacher: ["#efd58d", "#293043", "#4a7dbd"],
      clock: ["#30294f", "#a99be8", "#ed6a5a"],
      book: ["#efd58d", "#ed6a5a", "#4a7dbd"]
    };
    const [background, hair, shirt] = palettes[who] || palettes.book;
    p.fillStyle = background;
    p.fillRect(0, 0, 48, 48);
    p.fillStyle = "rgba(255,255,255,.22)";
    for (let y = 3; y < 48; y += 8) p.fillRect(0, y, 48, 2);
    if (who === "clock") {
      p.fillStyle = "#171633";
      p.fillRect(9, 6, 30, 34);
      p.fillStyle = "#a99be8";
      p.fillRect(12, 9, 24, 26);
      p.fillStyle = "#fff8e7";
      p.fillRect(15, 12, 18, 18);
      p.fillStyle = "#17223b";
      p.fillRect(23, 15, 3, 8);
      p.fillRect(25, 21, 6, 3);
      p.fillStyle = "#ed6a5a";
      p.fillRect(17, 25, 3, 3);
      p.fillRect(28, 25, 3, 3);
      return;
    }
    if (who === "book") {
      p.fillStyle = "#17223b";
      p.fillRect(8, 9, 33, 31);
      p.fillStyle = "#ed6a5a";
      p.fillRect(6, 6, 33, 31);
      p.fillStyle = "#fff8e7";
      p.fillRect(11, 11, 23, 4);
      p.fillRect(11, 19, 18, 3);
      p.fillRect(11, 26, 21, 3);
      p.fillStyle = "#ffd35a";
      p.fillRect(31, 29, 9, 9);
      return;
    }
    p.fillStyle = "#17223b";
    p.fillRect(10, 8, 28, 25);
    p.fillRect(13, 30, 23, 15);
    p.fillStyle = shirt;
    p.fillRect(11, 34, 27, 14);
    p.fillStyle = "#f0b58c";
    p.fillRect(13, 13, 22, 20);
    p.fillRect(8, 17, 5, 8);
    p.fillRect(35, 17, 5, 8);
    p.fillStyle = hair;
    p.fillRect(11, 7, 26, 9);
    p.fillRect(9, 11, 7, 13);
    p.fillRect(32, 10, 6, who === "tang" ? 24 : 10);
    if (who === "tang") {
      p.fillRect(5, 13, 7, 12);
      p.fillRect(37, 13, 6, 12);
    }
    p.fillStyle = "#17223b";
    p.fillRect(18, 20, 3, 4);
    p.fillRect(29, 20, 3, 4);
    p.fillRect(22, 28, 7, 2);
    if (who === "teacher") {
      p.fillStyle = "#17223b";
      p.fillRect(15, 18, 9, 7);
      p.fillRect(27, 18, 9, 7);
      p.fillStyle = "#f0b58c";
      p.fillRect(18, 20, 4, 3);
      p.fillRect(29, 20, 4, 3);
    }
  }

  function openDialogue(pages, onComplete) {
    clearKeys();
    state.modal = true;
    dialogue = { pages, index: 0, onComplete };
    ui.hint.classList.add("hidden");
    ui.dialog.classList.remove("hidden");
    updateUI();
    renderDialoguePage();
  }

  function renderDialoguePage() {
    if (!dialogue) return;
    const page = dialogue.pages[dialogue.index];
    const who = page.who || "book";
    const defaults = {
      player: ["我", "转学生"], tang: ["唐果", "同桌 · 想象力担当"],
      teacher: ["许老师", "班主任"], clock: ["标准钟", "噩梦的声音"], book: ["成长手册", "今天的新发现"]
    };
    ui.speakerName.textContent = page.name || defaults[who][0];
    ui.speakerRole.textContent = page.role || defaults[who][1];
    ui.dialogText.textContent = page.text;
    drawPortrait(who);
    ui.dialogChoices.innerHTML = "";
    ui.dialogChoices.classList.toggle("hidden", !page.choices);
    ui.dialogNext.classList.toggle("hidden", Boolean(page.choices));
    if (page.choices) {
      page.choices.forEach((choice) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "choice-button";
        button.textContent = choice.text;
        button.addEventListener("click", () => {
          sfx("click");
          closeDialogue(false);
          choice.action?.();
        });
        ui.dialogChoices.appendChild(button);
      });
    }
    sfx("talk");
  }

  function closeDialogue(runCallback = true) {
    if (!dialogue) return;
    const callback = dialogue.onComplete;
    dialogue = null;
    ui.dialog.classList.add("hidden");
    state.modal = false;
    updateUI();
    if (runCallback) callback?.();
  }

  function advanceDialogue() {
    if (!dialogue) return;
    if (dialogue.index < dialogue.pages.length - 1) {
      dialogue.index += 1;
      renderDialoguePage();
    } else {
      closeDialogue(true);
    }
  }

  function openPuzzle(content) {
    clearKeys();
    state.modal = true;
    ui.hint.classList.add("hidden");
    ui.puzzleCard.innerHTML = content;
    ui.puzzle.classList.remove("hidden");
    updateUI();
    ui.puzzleCard.querySelectorAll("[data-close-puzzle]").forEach((button) => {
      button.addEventListener("click", closePuzzle);
    });
  }

  function closePuzzle() {
    ui.puzzle.classList.add("hidden");
    ui.puzzleCard.innerHTML = "";
    state.modal = false;
    updateUI();
    sfx("click");
  }

  function wrongAnswer(button, message) {
    sfx("wrong");
    button.classList.add("is-wrong");
    const hint = ui.puzzleCard.querySelector(".puzzle-hint");
    if (hint) hint.textContent = message;
    setTimeout(() => button.classList.remove("is-wrong"), 350);
  }

  function openDayMath() {
    openPuzzle(`
      <div class="puzzle-kicker"><span>数学 · 比例尺</span><button class="puzzle-close" data-close-puzzle type="button">暂时离开</button></div>
      <h3>未来校园，应该建多宽？</h3>
      <p>设计图上的 <b>1 格代表实际 2 米</b>。图书馆在图纸上宽 6 格，实际宽度是多少？</p>
      <div class="scale-diagram"><i></i><i></i><i></i><i></i><i></i><i></i><b>6 格 = ? 米</b></div>
      <div class="puzzle-answers">
        <button class="answer-button" data-answer="8" type="button">8 米</button>
        <button class="answer-button" data-answer="12" type="button">12 米</button>
        <button class="answer-button" data-answer="24" type="button">24 米</button>
      </div>
      <p class="puzzle-hint">把每一格都换成 2 米试试。</p>
    `);
    ui.puzzleCard.querySelectorAll("[data-answer]").forEach((button) => {
      button.addEventListener("click", () => {
        if (button.dataset.answer !== "12") {
          wrongAnswer(button, "再想一格：1 格是 2 米，6 格就是 6 个 2 米。 ");
          return;
        }
        state.quest.mathDone = true;
        state.stats.logic += 2;
        closePuzzle();
        spawnParticles(192, 58, ["#73c8d5", "#ffd35a", "#fff8e7"], 20);
        sfx("correct");
        showToast("逻辑 +2 · 你解开了比例难题！");
        updateUI();
      });
    });
  }

  function openNightLogic() {
    openPuzzle(`
      <div class="puzzle-kicker"><span>逻辑灯塔 · 规律</span><button class="puzzle-close" data-close-puzzle type="button">暂时离开</button></div>
      <h3>镜子里的路每走一步就翻倍。</h3>
      <p>地上的砖块依次写着 <b>2、4、8、?</b>。踏上正确的数字，错误的路就会消失。</p>
      <div class="scale-diagram"><i></i><i></i><i></i><i></i><b>2 → 4 → 8 → ?</b></div>
      <div class="puzzle-answers">
        <button class="answer-button" data-answer="10" type="button">10</button>
        <button class="answer-button" data-answer="12" type="button">12</button>
        <button class="answer-button" data-answer="16" type="button">16</button>
      </div>
      <p class="puzzle-hint">观察相邻两个数字的关系。</p>
    `);
    ui.puzzleCard.querySelectorAll("[data-answer]").forEach((button) => {
      button.addEventListener("click", () => {
        if (button.dataset.answer !== "16") {
          wrongAnswer(button, "不是每次加 2。试试把前一个数字乘以 2。 ");
          return;
        }
        completeBeacon("logic");
      });
    });
  }

  function openNightExpression() {
    openPuzzle(`
      <div class="puzzle-kicker"><span>表达灯塔 · 回应</span><button class="puzzle-close" data-close-puzzle type="button">暂时离开</button></div>
      <h3>“不一样，就一定会被讨厌。”</h3>
      <p>红叉鸦把这句话重复了一百遍。想想白天那张设计纸，你准备怎样回答？</p>
      <div class="puzzle-answers puzzle-answers--single">
        <button class="answer-button" data-answer="yes" type="button">不一样，不代表不好。我们可以有很多种未来。</button>
        <button class="answer-button" data-answer="no" type="button">那还是把所有特别的地方都擦掉吧。</button>
      </div>
      <p class="puzzle-hint">有些声音很大，但不代表它说得对。</p>
    `);
    ui.puzzleCard.querySelectorAll("[data-answer]").forEach((button) => {
      button.addEventListener("click", () => {
        if (button.dataset.answer !== "yes") {
          wrongAnswer(button, "校园变得更灰了。再想想唐果长翅膀的图书馆。 ");
          return;
        }
        completeBeacon("expression");
      });
    });
  }

  function openNightCreativity() {
    openPuzzle(`
      <div class="puzzle-kicker"><span>创造灯塔 · 上色</span><button class="puzzle-close" data-close-puzzle type="button">暂时离开</button></div>
      <h3>给${designNames[state.quest.design]}选一种新颜色。</h3>
      <p>标准城说：“从来没有这种颜色。”所以，这次由你来决定。</p>
      <div class="color-answers">
        <button class="color-button" data-color="#ed6a5a" type="button" aria-label="晚霞红"></button>
        <button class="color-button" data-color="#ffd35a" type="button" aria-label="向日葵黄"></button>
        <button class="color-button" data-color="#69c5a5" type="button" aria-label="薄荷绿"></button>
      </div>
      <p class="puzzle-hint">创造题没有标准答案，选你喜欢的。</p>
    `);
    ui.puzzleCard.querySelectorAll("[data-color]").forEach((button) => {
      button.addEventListener("click", () => completeBeacon("creativity", button.dataset.color));
    });
  }

  function completeBeacon(type, color) {
    closePuzzle();
    state.beacons[type] = true;
    if (color) state.beaconColor = color;
    const point = beaconPositions[type];
    spawnParticles(point.x, point.y, ["#fff8e7", "#ffd35a", color || "#a99be8"], 28);
    state.flash = .22;
    sfx("correct");
    const count = Object.values(state.beacons).filter(Boolean).length;
    if (count === 3) {
      showToast("三座灯塔全部亮起！去面对黑板前的标准钟。", 3200);
    } else {
      const names = { logic: "逻辑", expression: "表达", creativity: "创造" };
      showToast(`${names[type]}灯塔已点亮 · ${count}/3`);
    }
    updateUI();
  }

  function chooseTangResponse(response) {
    if (state.quest.helpedTang) return;
    state.quest.helpedTang = true;
    state.quest.response = response;
    state.quest.bond = 1;
    state.stats.empathy += response === "together" ? 2 : 1;
    updateUI();
    openDialogue([
      {
        who: "tang",
        text: response === "together"
          ? "真的？那图书馆一定要长翅膀！不过，我们再加一个最不像学校的建筑吧。你来选！"
          : "嗯，至少先别把它弄丢。不过……要不要偷偷加一个不那么标准的建筑？你来选！",
        choices: [
          { text: "火箭图书馆：书本可以飞到任何班级。", action: () => chooseDesign("rocket") },
          { text: "树屋教室：下课就能爬树看云。", action: () => chooseDesign("tree") },
          { text: "滑梯食堂：打完饭直接滑到操场。", action: () => chooseDesign("slide") }
        ]
      }
    ]);
  }

  function chooseDesign(design) {
    state.quest.design = design;
    state.stats.creativity += 1;
    sfx("collect");
    spawnParticles(282, 153, ["#ed6a5a", "#69c5a5", "#ffd35a"], 18);
    showToast(`创造 +1 · 你们选择了${designNames[design]}！`);
    updateUI();
  }

  function talkToTeacher() {
    const q = state.quest;
    if (!q.metTeacher) {
      openDialogue([
        { who: "teacher", text: "早！今天全班要一起做“未来校园”模型。可唐果的设计纸被风吹走了，黑板上的比例题也还空着。" },
        { who: "teacher", text: "去帮帮她，再看看黑板。记住：未来校园没有标准答案，但数学比例可有。放学前来找我。" }
      ], () => {
        state.quest.metTeacher = true;
        updateUI();
        showToast("新任务：帮助唐果 + 解开比例题");
      });
      return;
    }
    if (q.helpedTang && q.mathDone) {
      openDialogue([
        { who: "teacher", text: `比例算得准确，${designNames[q.design]}也很有想法。原来“准确”和“不一样”可以同时做到。` },
        { who: "tang", text: "老师，这是我们俩一起做的！我以后还想给它加一条会拐弯的走廊。" },
        { who: "teacher", text: "那就明天继续。今天先把它收进成长手册——不知道今晚，它会梦到什么。" }
      ], showSummary);
      return;
    }
    const remaining = !q.helpedTang && !q.mathDone
      ? "图书角附近可能有被吹走的设计纸。黑板就在讲台后面。"
      : !q.helpedTang ? "唐果还在等你的设计纸。黑板上的题可以稍后再看。" : "只差黑板上的比例题了。1 格代表实际 2 米。";
    openDialogue([{ who: "teacher", text: remaining }]);
  }

  function talkToTang() {
    const q = state.quest;
    if (!q.talkedTang) {
      openDialogue([
        { who: "tang", text: "我画了一座长翅膀的图书馆……可刚才开窗，设计纸一下子被风吹走了！" },
        { who: "tang", text: "大家都说校园应该方方正正。你说，长翅膀会不会太奇怪了？" },
        { who: "player", text: "先把设计纸找回来，再决定它奇不奇怪。图书角在那边，对吧？" }
      ], () => {
        state.quest.talkedTang = true;
        updateUI();
        showToast("去左侧图书角附近寻找设计纸。 ");
      });
      return;
    }
    if (q.hasPaper && !q.helpedTang) {
      openDialogue([
        {
          who: "tang",
          text: "找到了！可是它皱了一点。要改成大家熟悉的方房子吗？",
          choices: [
            { text: "校园本来就可以不一样，我们一起做。", action: () => chooseTangResponse("together") },
            { text: "先做安全的样子，再留一点小创意。", action: () => chooseTangResponse("safe") }
          ]
        }
      ]);
      return;
    }
    if (!q.hasPaper) {
      openDialogue([{ who: "tang", text: "风是往左边图书角吹的。那张纸画着一对很大的蓝色翅膀，很好认！" }]);
      return;
    }
    openDialogue([{ who: "tang", text: `${designNames[q.design]}就放在模型正中间！今晚做梦，我也想住在里面。` }]);
  }

  function collectPaper() {
    if (state.quest.hasPaper) return;
    state.quest.hasPaper = true;
    sfx("collect");
    spawnParticles(40, 92, ["#fff8e7", "#73c8d5", "#ffd35a"], 16);
    showToast("找到设计纸：一座长翅膀的图书馆！");
    updateUI();
  }

  function interact() {
    if (!canControl()) return;
    initAudio();
    state.nearest = findNearest();
    if (!state.nearest) {
      showToast("再靠近一点，寻找闪光的角色或物品。", 1200);
      return;
    }
    sfx("click");
    const target = state.nearest.id;
    if (state.phase === "day") {
      if (target === "teacher") talkToTeacher();
      if (target === "tang") talkToTang();
      if (target === "paper") collectPaper();
      if (target === "blackboard") {
        if (state.quest.mathDone) {
          openDialogue([{ who: "book", text: "6 × 2 = 12。你已经把比例记进成长手册，还在旁边画了一座图书馆。" }]);
        } else {
          openDayMath();
        }
      }
    } else if (state.phase === "night") {
      if (target === "logic") openNightLogic();
      if (target === "expression") openNightExpression();
      if (target === "creativity") openNightCreativity();
      if (target === "boss") faceBoss();
    }
  }

  function faceBoss() {
    const count = Object.values(state.beacons).filter(Boolean).length;
    if (count < 3) {
      openDialogue([{ who: "clock", text: `还有 ${3 - count} 座灯塔没有亮。你只学会了服从，还没有学会……等等，你要去哪？` }]);
      return;
    }
    openDialogue([
      { who: "clock", text: "快点长大。不许出错。不能落后。只要所有孩子都一样，就谁也不会失败。" },
      { who: "tang", name: "唐果的回声", role: "友谊支援已连接", text: `可我们已经做出了${designNames[state.quest.design]}！准确和不一样，明明可以同时存在。` },
      {
        who: "player",
        text: "三座灯塔把钟面照得通亮。你把手放了上去。",
        choices: [
          { text: "“我们会长大，但不会长成同一个样子。”", action: winGame },
          { text: "“害怕的时候，我们也可以说出来、找人帮忙。”", action: winGame }
        ]
      }
    ]);
  }

  function useSkill() {
    if (!canControl()) return;
    initAudio();
    if (state.phase === "day") {
      const greetings = ["早上好！", "今天也很棒！", "一起做校园吧！"];
      state.greeting = { text: greetings[Math.floor(Math.random() * greetings.length)], time: 1.5 };
      sfx("talk");
      return;
    }
    if (state.skillCooldown > 0) return;
    state.skillCooldown = .9;
    state.burst = { time: .42, max: .42 };
    const p = state.player;
    state.enemies.forEach((enemy) => {
      const distance = Math.hypot(enemy.x - p.x, enemy.y - p.y);
      if (distance < 110) {
        enemy.stunned = 4.5;
        const push = distance || 1;
        enemy.x += (enemy.x - p.x) / push * 18;
        enemy.y += (enemy.y - p.y) / push * 18;
      }
    });
    spawnParticles(p.x, p.y - 5, ["#a99be8", "#69c5a5", "#ffd35a", "#fff8e7"], 18);
    sfx("burst");
  }

  function findNearest() {
    if (state.phase !== "day" && state.phase !== "night") return null;
    const p = state.player;
    let candidates = [];
    if (state.phase === "day") {
      candidates = [
        { id: "teacher", x: 104, y: 62, label: "和许老师交谈", radius: 29 },
        { id: "tang", x: 282, y: 158, label: "和唐果交谈", radius: 29 },
        { id: "blackboard", x: 192, y: 58, label: state.quest.mathDone ? "查看黑板" : "解开比例题", radius: 30 }
      ];
      if (state.quest.metTeacher && !state.quest.hasPaper) {
        candidates.push({ id: "paper", x: 40, y: 94, label: "捡起设计纸", radius: 27 });
      }
    } else {
      if (!state.beacons.logic) candidates.push({ id: "logic", ...beaconPositions.logic, label: "点亮逻辑灯塔", radius: 28 });
      if (!state.beacons.expression) candidates.push({ id: "expression", ...beaconPositions.expression, label: "点亮表达灯塔", radius: 28 });
      if (!state.beacons.creativity) candidates.push({ id: "creativity", ...beaconPositions.creativity, label: "点亮创造灯塔", radius: 28 });
      candidates.push({ id: "boss", x: 192, y: 60, label: "面对标准钟", radius: 31 });
    }
    let nearest = null;
    let nearestDistance = Infinity;
    candidates.forEach((candidate) => {
      const distance = Math.hypot(p.x - candidate.x, p.y - candidate.y);
      if (distance < candidate.radius && distance < nearestDistance) {
        nearest = candidate;
        nearestDistance = distance;
      }
    });
    return nearest;
  }

  function collides(x, y) {
    if (x < 9 || x > 375 || y < 58 || y > 229) return true;
    const box = { x: x - 5, y: y - 6, w: 10, h: 9 };
    const obstacles = [{ x: 10, y: 55, w: 57, h: 23 }, ...desks];
    return obstacles.some((obstacle) => (
      box.x < obstacle.x + obstacle.w && box.x + box.w > obstacle.x &&
      box.y < obstacle.y + obstacle.h && box.y + box.h > obstacle.y
    ));
  }

  function updatePlayer(dt) {
    const p = state.player;
    let dx = Number(keys.right) - Number(keys.left);
    let dy = Number(keys.down) - Number(keys.up);
    if (dx || dy) {
      const length = Math.hypot(dx, dy);
      dx /= length;
      dy /= length;
      const speed = state.phase === "night" ? 76 : 72;
      const nextX = p.x + dx * speed * dt;
      const nextY = p.y + dy * speed * dt;
      if (!collides(nextX, p.y)) p.x = nextX;
      if (!collides(p.x, nextY)) p.y = nextY;
      p.step += dt * 9;
      if (Math.abs(dx) > Math.abs(dy)) p.dir = dx > 0 ? "right" : "left";
      else p.dir = dy > 0 ? "down" : "up";
    } else {
      p.step = 0;
    }
  }

  function updateEnemies(dt) {
    const p = state.player;
    const playerIsMoving = Object.values(keys).some(Boolean);
    const inSafeZone = Object.entries(beaconPositions).some(([type, point]) => (
      state.beacons[type] && Math.hypot(p.x - point.x, p.y - point.y) < 48
    ));
    state.enemies.forEach((enemy) => {
      enemy.phase += dt * 5;
      if (enemy.stunned > 0) {
        enemy.stunned -= dt;
        return;
      }
      const dx = p.x - enemy.x;
      const dy = p.y - enemy.y;
      const distance = Math.hypot(dx, dy) || 1;
      if (distance < 112 && playerIsMoving) {
        enemy.x += dx / distance * enemy.speed * dt;
        enemy.y += dy / distance * enemy.speed * dt;
      } else {
        enemy.x = enemy.homeX + Math.sin(enemy.phase * .43) * 22;
        enemy.y = enemy.homeY + Math.cos(enemy.phase * .35) * 13;
      }
      enemy.x = Math.max(12, Math.min(372, enemy.x));
      enemy.y = Math.max(58, Math.min(224, enemy.y));
      if (distance < 13 && state.invulnerable <= 0 && !inSafeZone) hitPlayer(enemy);
    });
  }

  function hitPlayer(enemy) {
    state.hearts -= 1;
    state.invulnerable = 3.5;
    state.shake = 7;
    const p = state.player;
    const dx = p.x - enemy.x;
    const dy = p.y - enemy.y;
    const distance = Math.hypot(dx, dy) || 1;
    const nextX = Math.max(10, Math.min(374, p.x + dx / distance * 24));
    const nextY = Math.max(59, Math.min(228, p.y + dy / distance * 24));
    if (!collides(nextX, nextY)) {
      p.x = nextX;
      p.y = nextY;
    }
    enemy.stunned = 4;
    enemy.x = enemy.homeX;
    enemy.y = enemy.homeY;
    spawnParticles(p.x, p.y, ["#ed6a5a", "#fff8e7"], 12);
    renderHearts();
    sfx("hit");
    if (state.hearts <= 0) gameOver();
  }

  function spawnParticles(x, y, colors, count = 14) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 18 + Math.random() * 48;
      state.particles.push({
        x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 12,
        life: .55 + Math.random() * .65, max: 1.2,
        color: colors[Math.floor(Math.random() * colors.length)],
        size: 1 + Math.floor(Math.random() * 3)
      });
    }
  }

  function updateParticles(dt) {
    state.particles.forEach((particle) => {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += 34 * dt;
    });
    state.particles = state.particles.filter((particle) => particle.life > 0);
  }

  function updateGame(dt) {
    updatePlayer(dt);
    updateParticles(dt);
    state.nearest = findNearest();
    ui.hint.classList.toggle("hidden", !state.nearest || state.modal);
    if (state.nearest) ui.hint.querySelector("span").textContent = state.nearest.label;
    if (state.greeting) {
      state.greeting.time -= dt;
      if (state.greeting.time <= 0) state.greeting = null;
    }
    if (state.phase === "night") {
      state.invulnerable = Math.max(0, state.invulnerable - dt);
      state.skillCooldown = Math.max(0, state.skillCooldown - dt);
      state.shake = Math.max(0, state.shake - dt * 20);
      state.flash = Math.max(0, state.flash - dt);
      if (state.burst) {
        state.burst.time -= dt;
        if (state.burst.time <= 0) state.burst = null;
      }
      updateEnemies(dt);
      const cooldownLabel = state.skillCooldown > 0 ? state.skillCooldown.toFixed(1) : "想象";
      if (cooldownLabel !== lastCooldownLabel) {
        ui.skillLabel.textContent = cooldownLabel;
        ui.skillButton.classList.toggle("is-cooling", state.skillCooldown > 0);
        lastCooldownLabel = cooldownLabel;
      }
    }
  }

  function fill(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  function text(value, x, y, size, color, align = "left") {
    ctx.fillStyle = color;
    ctx.font = `bold ${size}px "Courier New", "Microsoft YaHei", monospace`;
    ctx.textAlign = align;
    ctx.textBaseline = "top";
    ctx.fillText(value, Math.round(x), Math.round(y));
  }

  function drawCloud(x, y, color) {
    fill(x + 8, y, 25, 7, color);
    fill(x, y + 6, 46, 9, color);
    fill(x + 13, y - 5, 13, 7, color);
  }

  function drawTitleScene() {
    fill(0, 0, 384, 240, "#73c8d5");
    fill(0, 119, 384, 121, "#aed8c1");
    fill(0, 170, 384, 70, "#6da887");
    fill(324, 18, 28, 28, "#ffd35a");
    fill(320, 24, 36, 16, "#ffd35a");
    drawCloud(238 + Math.sin(state.elapsed * .25) * 9, 34, "#eaf3da");
    drawCloud(346 + Math.sin(state.elapsed * .18) * 5, 76, "#d6e9d5");
    fill(213, 97, 159, 82, "#f4e2b6");
    fill(207, 88, 171, 14, "#c95b50");
    fill(222, 77, 140, 13, "#ed6a5a");
    fill(274, 55, 45, 38, "#f4e2b6");
    fill(270, 51, 53, 8, "#c95b50");
    fill(287, 62, 20, 20, "#17223b");
    fill(290, 65, 14, 14, "#fff8e7");
    fill(296, 67, 2, 8, "#17223b");
    fill(297, 73, 5, 2, "#17223b");
    for (let x = 224; x < 363; x += 28) {
      fill(x, 113, 18, 22, "#497e9b");
      fill(x + 3, 116, 12, 14, "#9bd5d4");
      fill(x, 148, 18, 20, "#497e9b");
      fill(x + 3, 151, 12, 12, "#ffd98a");
    }
    fill(281, 145, 25, 34, "#725147");
    fill(286, 153, 15, 26, "#30465c");
    fill(184, 177, 200, 5, "#e8d7a5");
    for (let x = 193; x < 380; x += 18) fill(x, 184, 10, 5, "#d6c79c");
    drawCharacter("player", 267, 207 + Math.sin(state.elapsed * 3), "right", state.elapsed * 4);
    drawCharacter("tang", 302, 201 + Math.sin(state.elapsed * 3 + 1), "left", 0);
    fill(343, 199, 22, 4, "#51785e");
    fill(348, 181, 4, 20, "#6c493d");
    fill(338, 172, 25, 15, "#4d8b62");
    fill(343, 166, 16, 12, "#69a66f");
    const planeX = 344 - (state.elapsed * 12 % 130);
    fill(planeX, 47 + Math.sin(state.elapsed * 2) * 4, 12, 3, "#fff8e7");
    fill(planeX + 7, 44 + Math.sin(state.elapsed * 2) * 4, 5, 3, "#fff8e7");
  }

  function drawClassroomBase(night) {
    const wall = night ? "#30284f" : "#e8d9ae";
    const wallDark = night ? "#241e41" : "#c8b98e";
    const floorA = night ? "#393052" : "#d7c798";
    const floorB = night ? "#352c4d" : "#cfbd8b";
    fill(0, 0, 384, 240, wall);
    fill(0, 44, 384, 7, wallDark);
    fill(0, 51, 384, 189, floorA);
    for (let y = 51; y < 240; y += 16) {
      for (let x = 0; x < 384; x += 16) {
        if (((x / 16) + Math.floor(y / 16)) % 2 === 0) fill(x, y, 16, 16, floorB);
        fill(x, y, 1, 16, night ? "#40375b" : "#ddcda0");
        fill(x, y, 16, 1, night ? "#40375b" : "#ddcda0");
      }
    }

    fill(12, 10, 66, 29, night ? "#18172f" : "#8b6a4b");
    fill(16, 14, 58, 21, night ? "#615788" : "#9bd5d4");
    fill(44, 14, 3, 21, night ? "#30284f" : "#e8d9ae");
    fill(16, 23, 58, 3, night ? "#30284f" : "#e8d9ae");
    if (!night) {
      fill(21, 16, 14, 6, "#edf4d9");
      fill(55, 17, 10, 5, "#edf4d9");
    } else {
      fill(21, 16, 3, 3, "#d8d0ff");
      fill(59, 17, 2, 2, "#d8d0ff");
    }

    fill(126, 7, 135, 39, night ? "#151426" : "#785b3d");
    fill(131, 11, 125, 30, night ? "#27243d" : "#3e745d");
    fill(136, 37, 37, 2, night ? "#655b7d" : "#b5d0a9");
    text(night ? "标 准 答 案" : "未 来 校 园", 193, 17, 10, night ? "#8e83b0" : "#edf2cd", "center");
    if (!night) text("1 格 = 2 米", 243, 31, 6, "#d8e6c3", "right");
    else text("快点 · 一样 · 别错", 243, 31, 6, "#776c96", "right");

    fill(306, 8, 54, 42, night ? "#171426" : "#9a7954");
    fill(311, 13, 44, 37, night ? "#3e345b" : "#b79061");
    fill(348, 31, 3, 3, night ? "#a99be8" : "#f3d27a");
    text(night ? "出口?" : "四年级", 333, 17, 6, night ? "#8e83b0" : "#f8e8be", "center");

    fill(10, 55, 57, 23, night ? "#211b39" : "#8a6647");
    fill(14, 58, 49, 16, night ? "#483b62" : "#d9b778");
    const bookColors = night ? ["#71668e", "#4e476e", "#655878"] : ["#ed6a5a", "#4a7dbd", "#69c5a5", "#ffd35a"];
    for (let i = 0; i < 8; i += 1) {
      fill(17 + i * 5, 60 + (i % 2), 4, 12 - (i % 2), bookColors[i % bookColors.length]);
    }
    fill(73, 56, 12, 16, night ? "#312746" : "#b67552");
    fill(76, 45, 5, 13, night ? "#463758" : "#56805b");
    fill(68, 44, 11, 7, night ? "#4e4262" : "#69a66f");
    fill(80, 40, 10, 9, night ? "#4e4262" : "#75ae72");

    desks.forEach((desk, index) => drawDesk(desk, night, index));
    if (night) {
      fill(145, 112, 11, 7, "#776a8d");
      fill(225, 166, 9, 5, "#5f547a");
      fill(18, 156, 8, 6, "#746585");
    }
  }

  function drawDesk(desk, night, index) {
    fill(desk.x + 3, desk.y + 5, desk.w, desk.h + 6, night ? "#28213d" : "#a78c63");
    fill(desk.x, desk.y, desk.w, desk.h, night ? "#5a4a6b" : "#b88d5d");
    fill(desk.x + 3, desk.y + 3, desk.w - 6, desk.h - 7, night ? "#6c5878" : "#d9b478");
    fill(desk.x + 5, desk.y + desk.h, 4, 9, night ? "#2b243e" : "#795d43");
    fill(desk.x + desk.w - 9, desk.y + desk.h, 4, 9, night ? "#2b243e" : "#795d43");
    fill(desk.x + 8, desk.y + desk.h + 7, desk.w - 16, 8, night ? "#342a47" : "#8c765b");
    if (index % 2 === 0) {
      fill(desk.x + 15, desk.y + 5, 18, 9, night ? "#8a7c9c" : "#f4edce");
      fill(desk.x + 23, desk.y + 5, 2, 9, night ? "#5b4e70" : "#73a2b8");
    }
  }

  function drawCharacter(who, x, y, dir = "down", step = 0) {
    const palettes = {
      player: { hair: "#3b2b35", shirt: "#ed6a5a", pants: "#34415a", accent: "#ffd35a" },
      tang: { hair: "#563549", shirt: "#69c5a5", pants: "#38556a", accent: "#73c8d5" },
      teacher: { hair: "#293043", shirt: "#4a7dbd", pants: "#30384e", accent: "#fff8e7" }
    };
    const p = palettes[who] || palettes.player;
    const bob = step ? Math.round(Math.sin(step * Math.PI) * 1) : 0;
    const leg = step && Math.sin(step * Math.PI) > 0 ? 1 : 0;
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.globalAlpha *= 1;
    ctx.fillStyle = "rgba(23,34,59,.25)";
    ctx.fillRect(-7, -2, 14, 4);
    fill(-5 + leg, -4, 4, 5, p.pants);
    fill(1 - leg, -4, 4, 5, p.pants);
    fill(-6 + leg, 0, 5, 2, "#17223b");
    fill(1 - leg, 0, 5, 2, "#17223b");
    fill(-7, -13 + bob, 14, 11, "#17223b");
    fill(-5, -12 + bob, 10, 9, p.shirt);
    fill(-7, -11 + bob, 2, 6, "#efb38b");
    fill(5, -11 + bob, 2, 6, "#efb38b");
    if (who === "player") fill(3, -11 + bob, 3, 5, p.accent);
    if (who === "teacher") fill(-1, -12 + bob, 2, 7, p.accent);
    fill(-7, -24 + bob, 14, 12, "#17223b");
    fill(-5, -22 + bob, 10, 9, "#efb38b");
    fill(-6, -25 + bob, 12, 5, p.hair);
    fill(-7, -22 + bob, 3, 7, p.hair);
    fill(4, -22 + bob, 3, who === "tang" ? 10 : 6, p.hair);
    if (who === "tang") {
      fill(-9, -21 + bob, 3, 8, p.hair);
      fill(7, -21 + bob, 3, 8, p.hair);
    }
    if (dir !== "up") {
      const eyeOffset = dir === "left" ? -1 : dir === "right" ? 1 : 0;
      fill(-3 + eyeOffset, -18 + bob, 2, 2, "#17223b");
      fill(2 + eyeOffset, -18 + bob, 2, 2, "#17223b");
      fill(-1 + eyeOffset, -14 + bob, 3, 1, "#b96f67");
    } else {
      fill(-5, -21 + bob, 10, 6, p.hair);
    }
    if (who === "teacher" && dir !== "up") {
      fill(-5, -20 + bob, 5, 4, "#17223b");
      fill(1, -20 + bob, 5, 4, "#17223b");
      fill(-4, -19 + bob, 3, 2, "#efb38b");
      fill(2, -19 + bob, 3, 2, "#efb38b");
    }
    ctx.restore();
  }

  function drawMarker(x, y, symbol = "!", color = "#ffd35a") {
    const bob = Math.round(Math.sin(state.elapsed * 5) * 2);
    fill(x - 6, y - 18 + bob, 12, 12, "#17223b");
    fill(x - 4, y - 16 + bob, 8, 8, color);
    fill(x - 2, y - 6 + bob, 4, 3, "#17223b");
    text(symbol, x, y - 15 + bob, 7, "#17223b", "center");
  }

  function drawPaper() {
    const glow = .35 + Math.sin(state.elapsed * 5) * .15;
    ctx.globalAlpha = glow;
    fill(27, 81, 26, 24, "#fff8e7");
    ctx.globalAlpha = 1;
    fill(33, 87, 14, 10, "#17223b");
    fill(34, 86, 12, 9, "#fff8e7");
    fill(35, 88, 5, 2, "#73c8d5");
    fill(40, 87, 5, 3, "#73c8d5");
    fill(38, 91, 6, 1, "#ed6a5a");
  }

  function drawDay() {
    drawClassroomBase(false);
    if (state.quest.metTeacher && !state.quest.hasPaper) drawPaper();
    drawCharacter("teacher", 104, 65, "down", 0);
    drawCharacter("tang", 282, 163, "left", 0);
    drawCharacter("player", state.player.x, state.player.y, state.player.dir, state.player.step);
    const q = state.quest;
    if (!q.metTeacher || (q.helpedTang && q.mathDone)) drawMarker(104, 49, q.metTeacher ? "✓" : "!");
    if (q.metTeacher && !q.hasPaper) drawMarker(40, 82, "?", "#73c8d5");
    if (q.metTeacher && (!q.talkedTang || (q.hasPaper && !q.helpedTang))) drawMarker(282, 147, q.hasPaper ? "!" : "?");
    if (q.metTeacher && !q.mathDone) drawMarker(192, 49, "∑", "#73c8d5");
    if (state.greeting) drawSpeechBubble(state.greeting.text, state.player.x, state.player.y - 33);
    drawParticles();
  }

  function drawSpeechBubble(value, x, y) {
    const width = Math.max(44, value.length * 10 + 10);
    const left = Math.max(3, Math.min(381 - width, x - width / 2));
    fill(left, y - 16, width, 15, "#17223b");
    fill(left + 2, y - 14, width - 4, 11, "#fff8e7");
    fill(x - 2, y - 1, 4, 3, "#17223b");
    text(value, left + width / 2, y - 12, 7, "#17223b", "center");
  }

  function drawBeacon(type) {
    const point = beaconPositions[type];
    const active = state.beacons[type];
    const colors = { logic: "#79aef0", expression: "#f08c9c", creativity: state.beaconColor };
    const labels = { logic: "逻", expression: "情", creativity: "创" };
    const color = active ? colors[type] : "#766c8e";
    if (active) {
      const gradient = ctx.createRadialGradient(point.x, point.y, 3, point.x, point.y, 52);
      gradient.addColorStop(0, `${color}66`);
      gradient.addColorStop(1, `${color}00`);
      ctx.fillStyle = gradient;
      ctx.fillRect(point.x - 52, point.y - 52, 104, 104);
      ctx.globalAlpha = .18 + Math.sin(state.elapsed * 4) * .05;
      fill(point.x - 7, 48, 14, point.y - 48, color);
      ctx.globalAlpha = 1;
    }
    fill(point.x - 10, point.y + 3, 20, 6, "#171633");
    fill(point.x - 7, point.y - 2, 14, 7, active ? color : "#514765");
    fill(point.x - 4, point.y - 15, 8, 14, "#171633");
    fill(point.x - 2, point.y - 13, 4, 10, color);
    if (active) {
      fill(point.x - 1, point.y - 20 + Math.sin(state.elapsed * 4) * 2, 3, 5, "#fff8e7");
    } else {
      drawMarker(point.x, point.y - 14, labels[type], color);
    }
  }

  function drawBoss() {
    const x = 192;
    const y = 64;
    const active = Object.values(state.beacons).every(Boolean);
    const swing = Math.round(Math.sin(state.elapsed * 3) * 3);
    fill(x - 16, y - 22, 32, 32, "#111027");
    fill(x - 13, y - 19, 26, 26, active ? "#fff8e7" : "#766a9a");
    fill(x - 10, y - 16, 20, 20, active ? "#ffdca0" : "#29243f");
    fill(x - 1, y - 13, 3, 11, "#17223b");
    fill(x, y - 4, 7, 3, "#17223b");
    fill(x - 10, y - 26, 8, 5, "#171633");
    fill(x + 3, y - 26, 8, 5, "#171633");
    fill(x - 9, y + 10, 18, 13, "#171633");
    fill(x + swing - 2, y + 12, 5, 8, active ? "#ffd35a" : "#a99be8");
    if (!active) {
      fill(x - 7, y + 1, 4, 3, "#ed6a5a");
      fill(x + 4, y + 1, 4, 3, "#ed6a5a");
    } else {
      drawMarker(x, y - 22, "★", "#ffd35a");
    }
  }

  function drawEnemy(enemy) {
    const flap = Math.sin(enemy.phase * 3) > 0 ? 2 : -1;
    ctx.save();
    if (enemy.stunned > 0 && Math.floor(enemy.stunned * 8) % 2 === 0) ctx.globalAlpha = .45;
    fill(enemy.x - 8, enemy.y - 4, 16, 10, "#151329");
    fill(enemy.x - 13, enemy.y - 6 - flap, 8, 5, "#29243f");
    fill(enemy.x + 5, enemy.y - 6 - flap, 8, 5, "#29243f");
    fill(enemy.x - 3, enemy.y - 8, 6, 5, "#29243f");
    fill(enemy.x + 4, enemy.y - 5, 5, 3, "#ed6a5a");
    fill(enemy.x - 4, enemy.y - 2, 2, 6, "#ed6a5a");
    fill(enemy.x - 6, enemy.y, 6, 2, "#ed6a5a");
    if (enemy.stunned > 0) {
      text("★", enemy.x - 8, enemy.y - 17, 7, "#ffd35a", "center");
      text("★", enemy.x + 9, enemy.y - 14, 6, "#a99be8", "center");
    }
    ctx.restore();
  }

  function drawBurst() {
    if (!state.burst) return;
    const progress = 1 - state.burst.time / state.burst.max;
    const radius = 10 + progress * 58;
    ctx.globalAlpha = 1 - progress;
    for (let i = 0; i < 24; i += 1) {
      const angle = i / 24 * Math.PI * 2;
      fill(state.player.x + Math.cos(angle) * radius - 2, state.player.y - 5 + Math.sin(angle) * radius - 2, 4, 4, i % 2 ? "#a99be8" : "#69c5a5");
    }
    ctx.globalAlpha = 1;
  }

  function drawNight() {
    ctx.save();
    if (state.shake > 0) ctx.translate(Math.round((Math.random() - .5) * state.shake), Math.round((Math.random() - .5) * state.shake));
    drawClassroomBase(true);
    Object.keys(beaconPositions).forEach(drawBeacon);
    drawBoss();
    state.enemies.forEach(drawEnemy);
    if (!(state.invulnerable > 0 && Math.floor(state.invulnerable * 10) % 2 === 0)) {
      drawCharacter("player", state.player.x, state.player.y, state.player.dir, state.player.step);
    }
    drawBurst();
    drawParticles();
    const p = state.player;
    const vignette = ctx.createRadialGradient(p.x, p.y, 50, p.x, p.y, 240);
    vignette.addColorStop(0, "rgba(15,12,42,0)");
    vignette.addColorStop(1, "rgba(15,12,42,.43)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, 384, 240);
    if (state.flash > 0) {
      ctx.globalAlpha = state.flash * 2.5;
      fill(0, 0, 384, 240, "#fff8e7");
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function drawWinScene() {
    fill(0, 0, 384, 240, "#f5b57d");
    fill(0, 86, 384, 154, "#ffe0a0");
    fill(0, 167, 384, 73, "#8fc6a1");
    fill(167, 25, 48, 48, "#ffd35a");
    drawCloud(20 + Math.sin(state.elapsed * .2) * 8, 40, "#fff0ce");
    drawCloud(294 + Math.sin(state.elapsed * .25) * 7, 65, "#fff0ce");
    fill(102, 98, 180, 81, "#f5e3b9");
    fill(94, 89, 196, 13, "#ed6a5a");
    fill(159, 67, 64, 29, "#69c5a5");
    fill(176, 75, 31, 21, "#73c8d5");
    for (let x = 114; x < 272; x += 39) {
      fill(x, 116, 24, 27, "#4a7dbd");
      fill(x + 4, 120, 16, 18, "#a6e1d6");
    }
    fill(180, 141, 26, 38, "#725147");
    drawCharacter("player", 160, 202, "up", 0);
    drawCharacter("tang", 222, 202, "up", 0);
    for (let i = 0; i < 18; i += 1) {
      const x = (i * 47 + 20) % 384;
      const y = (i * 31 + state.elapsed * 8) % 150;
      fill(x, y, 3, 5, ["#ed6a5a", "#ffd35a", "#69c5a5"][i % 3]);
    }
  }

  function drawParticles() {
    state.particles.forEach((particle) => {
      ctx.globalAlpha = Math.min(1, particle.life * 2);
      fill(particle.x, particle.y, particle.size, particle.size, particle.color);
    });
    ctx.globalAlpha = 1;
  }

  function draw() {
    ctx.clearRect(0, 0, 384, 240);
    if (state.phase === "title") drawTitleScene();
    else if (state.phase === "day" || state.phase === "summary") drawDay();
    else if (state.phase === "win") drawWinScene();
    else drawNight();
  }

  function loop(timestamp) {
    const dt = Math.min(.034, (timestamp - previousTime) / 1000 || .016);
    previousTime = timestamp;
    state.elapsed += dt;
    if (canControl()) updateGame(dt);
    draw();
    requestAnimationFrame(loop);
  }

  document.querySelectorAll("[data-dir]").forEach((button) => {
    const dir = button.dataset.dir;
    const press = (event) => {
      event.preventDefault();
      if (!canControl()) return;
      initAudio();
      clearKeys();
      keys[dir] = true;
      button.classList.add("is-pressed");
      button.setPointerCapture?.(event.pointerId);
    };
    const release = (event) => {
      event.preventDefault();
      keys[dir] = false;
      button.classList.remove("is-pressed");
    };
    button.addEventListener("pointerdown", press);
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", release);
    button.addEventListener("contextmenu", (event) => event.preventDefault());
  });

  window.addEventListener("keydown", (event) => {
    if (directionKeys[event.code]) {
      event.preventDefault();
      if (canControl()) keys[directionKeys[event.code]] = true;
    }
    if ((event.code === "KeyE" || event.code === "Enter") && !event.repeat) {
      if (!ui.dialog.classList.contains("hidden") && !ui.dialogNext.classList.contains("hidden")) {
        event.preventDefault();
        advanceDialogue();
        return;
      }
      if (event.code === "KeyE") {
        event.preventDefault();
        interact();
      }
    }
    if (event.code === "Space" && !event.repeat) {
      event.preventDefault();
      useSkill();
    }
  });

  window.addEventListener("keyup", (event) => {
    if (directionKeys[event.code]) {
      event.preventDefault();
      keys[directionKeys[event.code]] = false;
    }
  });

  window.addEventListener("blur", clearKeys);
  document.addEventListener("visibilitychange", () => { if (document.hidden) clearKeys(); });

  $("startButton").addEventListener("click", () => { initAudio(); startDay(); });
  $("restartButton").addEventListener("click", startDay);
  $("titleButton").addEventListener("click", returnToTitle);
  $("toNightButton").addEventListener("click", showNightIntro);
  $("enterNightButton").addEventListener("click", enterNight);
  $("retryButton").addEventListener("click", retryNight);
  ui.actionButton.addEventListener("click", interact);
  ui.skillButton.addEventListener("click", useSkill);
  ui.dialogNext.addEventListener("click", advanceDialogue);

  $("soundButton").addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    $("soundButton").setAttribute("aria-pressed", String(soundEnabled));
    $("soundButton").setAttribute("aria-label", soundEnabled ? "关闭音效" : "开启音效");
    try { localStorage.setItem("school-demo-sound", soundEnabled ? "on" : "off"); } catch (_) { /* 本地存储不可用时仅保留当前设置 */ }
    if (soundEnabled) { initAudio(); sfx("click"); }
  });

  $("helpButton").addEventListener("click", () => {
    if (!ui.help.classList.contains("hidden")) return;
    state.helpWasModal = state.modal;
    state.modal = true;
    clearKeys();
    ui.help.classList.remove("hidden");
    updateUI();
    sfx("click");
  });

  $("closeHelpButton").addEventListener("click", () => {
    ui.help.classList.add("hidden");
    state.modal = state.helpWasModal;
    updateUI();
    sfx("click");
  });

  updateUI();
  returnToTitle();
  requestAnimationFrame(loop);
})();
