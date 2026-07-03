const socket = io();

const displayScreen = document.querySelector(".display-screen");
const numberView = document.getElementById("numberView");
const bingoView = document.getElementById("bingoView");
const welcomeView = document.getElementById("welcomeView");
const fireworks = document.getElementById("fireworks");
const currentNumberBadge = document.getElementById("currentNumberBadge");
const currentNumber = document.getElementById("currentNumber");
const welcomeTitle = document.getElementById("welcomeTitle");
const welcomeMessage = document.getElementById("welcomeMessage");
const recentCalls = document.getElementById("recentCalls");
const calledBoard = document.getElementById("calledBoard");
const displayPattern = document.getElementById("displayPattern");
const patternBoardTitle = document.getElementById("patternBoardTitle");
const patternBoard = document.getElementById("patternBoard");
const patternNotes = document.getElementById("patternNotes");
const enableAudioButton = document.getElementById("enableAudioButton");
const fullscreenButton = document.getElementById("fullscreenButton");
const displayUrlParams = new URLSearchParams(window.location.search);
const displayAudioEnabledByUrl = displayUrlParams.get("audio") === "1";
const fullscreenEnabledByUrl = displayUrlParams.get("fullscreen") === "1";
const displayAudio = window.createBingoAudioController({
  enableButton: displayAudioEnabledByUrl ? enableAudioButton : null
});

const fireworkColors = ["#ffd84d", "#ff5d73", "#54d6ff", "#7ef0a8", "#c78cff"];
const bingoColumns = [
  { letter: "B", start: 1, end: 15 },
  { letter: "I", start: 16, end: 30 },
  { letter: "N", start: 31, end: 45 },
  { letter: "G", start: 46, end: 60 },
  { letter: "O", start: 61, end: 75 }
];
const bingoLetters = bingoColumns.map((column) => column.letter);
const patternsWithoutNColumn = new Set([
  "Corners",
  "Four Corners or Inner Corners",
  "X",
  "Checkbox",
  "Postage Stamp",
  "Two Postage Stamps"
]);
let fireworksStarted = false;
let fireworksTimer = null;
let currentPattern = "Regular Bingo";
let patternCycleIndex = 0;

function getRow(rowIndex) {
  return Array.from({ length: 5 }, (unused, columnIndex) => rowIndex * 5 + columnIndex);
}

function getColumn(columnIndex) {
  return Array.from({ length: 5 }, (unused, rowIndex) => rowIndex * 5 + columnIndex);
}

function getSquareCells(startRow, startColumn, size) {
  const cells = [];

  for (let rowIndex = startRow; rowIndex < startRow + size; rowIndex += 1) {
    for (let columnIndex = startColumn; columnIndex < startColumn + size; columnIndex += 1) {
      cells.push(rowIndex * 5 + columnIndex);
    }
  }

  return cells;
}

function combineCells(...cellGroups) {
  return [...new Set(cellGroups.flat())];
}

function getTwoShapeCycles(shapeCycles) {
  const cycles = [];

  for (let firstIndex = 0; firstIndex < shapeCycles.length; firstIndex += 1) {
    for (let secondIndex = firstIndex + 1; secondIndex < shapeCycles.length; secondIndex += 1) {
      const firstCells = new Set(shapeCycles[firstIndex]);
      const shapesOverlap = shapeCycles[secondIndex].some((cell) => firstCells.has(cell));

      if (shapesOverlap) {
        continue;
      }

      cycles.push(combineCells(shapeCycles[firstIndex], shapeCycles[secondIndex]));
    }
  }

  return cycles;
}

const regularPatternCycles = [
  getRow(0),
  getRow(1),
  getRow(2),
  getRow(3),
  getRow(4),
  getColumn(0),
  getColumn(1),
  getColumn(2),
  getColumn(3),
  getColumn(4),
  [0, 6, 12, 18, 24],
  [4, 8, 12, 16, 20]
];

const hardLineNoSpaceCycles = regularPatternCycles.filter((cells) => {
  return !cells.includes(12);
});

const doublePatternCycles = [
  combineCells(getRow(0), getRow(1)),
  combineCells(getRow(2), getRow(3)),
  combineCells(getColumn(0), getColumn(4)),
  combineCells(getColumn(1), getColumn(3)),
  [0, 6, 12, 18, 24, 4, 8, 12, 16, 20]
];

const cornerPostageStampCycles = [
  getSquareCells(0, 0, 2),
  getSquareCells(0, 3, 2),
  getSquareCells(3, 0, 2),
  getSquareCells(3, 3, 2)
];

const floatingPostageStampCycles = [];
const boxCycles = [];

for (let rowIndex = 0; rowIndex <= 3; rowIndex += 1) {
  for (let columnIndex = 0; columnIndex <= 3; columnIndex += 1) {
    floatingPostageStampCycles.push(getSquareCells(rowIndex, columnIndex, 2));
  }
}

for (let rowIndex = 0; rowIndex <= 2; rowIndex += 1) {
  for (let columnIndex = 0; columnIndex <= 2; columnIndex += 1) {
    boxCycles.push(getSquareCells(rowIndex, columnIndex, 3));
  }
}

const patternCycles = {
  "Regular Bingo": regularPatternCycles,
  "Hard Line No Space": hardLineNoSpaceCycles,
  "Double Bingo": doublePatternCycles,
  "Four Corners or Inner Corners": [
    [0, 4, 20, 24],
    [6, 8, 16, 18]
  ],
  "Postage Stamp": cornerPostageStampCycles,
  "Two Postage Stamps": getTwoShapeCycles(cornerPostageStampCycles),
  "Floating Postage Stamp": floatingPostageStampCycles,
  "Floating Two Postage Stamps": getTwoShapeCycles(floatingPostageStampCycles),
  "Box": boxCycles
};

const patternCells = {
  "Corners": [0, 4, 20, 24],
  "X": [0, 4, 6, 8, 12, 16, 18, 20, 24],
  "Checkbox": [4, 8, 10, 12, 15, 16, 20],
  "Picture Frame": [
    ...getRow(0),
    ...getRow(4),
    ...getColumn(0),
    ...getColumn(4)
  ],
  "Blackout": Array.from({ length: 25 }, (unused, index) => index)
};

const patternNotesByName = {
  "Regular Bingo": "Complete any full row, column, or diagonal. The center square is free.",
  "Hard Line No Space": "Complete any full row, column, or diagonal that does not use the free space.",
  "Double Bingo": "Complete any two bingo lines at the same time.",
  "Corners": "Cover all four outside corners.",
  "Four Corners or Inner Corners": "Cover either the four outside corners or the four inner corners.",
  "X": "Cover both diagonals. The center free space counts automatically.",
  "Checkbox": "Cover the checkmark shape shown on the card.",
  "Postage Stamp": "Cover any 2 by 2 square in one outside corner.",
  "Two Postage Stamps": "Cover any two corner postage stamps.",
  "Floating Postage Stamp": "Cover any 2 by 2 square anywhere on the card.",
  "Floating Two Postage Stamps": "Cover any two non-overlapping 2 by 2 squares anywhere on the card.",
  "Picture Frame": "Cover the full outside border of the card.",
  "Box": "Cover any 3 by 3 square anywhere on the card.",
  "Blackout": "Cover every square on the card."
};

for (let index = 0; index < 25; index += 1) {
  const cell = document.createElement("span");
  cell.className = "pattern-board-cell";
  cell.dataset.index = index;

  if (index === 12) {
    cell.textContent = "FREE";
  }

  patternBoard.appendChild(cell);
}

for (const column of bingoColumns) {
  const row = document.createElement("div");
  row.className = `called-board-row called-board-row-${column.letter.toLowerCase()}`;

  const rowLabel = document.createElement("div");
  rowLabel.className = `called-board-letter called-board-letter-${column.letter.toLowerCase()}`;
  rowLabel.textContent = column.letter;
  row.appendChild(rowLabel);

  for (let value = column.start; value <= column.end; value += 1) {
    const number = `${column.letter}${value}`;
    const ball = document.createElement("span");
    ball.className = `called-board-ball called-board-ball-${column.letter.toLowerCase()}`;
    ball.dataset.number = number;
    ball.textContent = value;
    row.appendChild(ball);
  }

  calledBoard.appendChild(row);
}

function createFirework(x, y, color) {
  const burst = document.createElement("div");
  burst.className = "firework";
  burst.style.left = `${x}%`;
  burst.style.top = `${y}%`;
  burst.style.setProperty("--firework-color", color);

  for (let sparkIndex = 0; sparkIndex < 12; sparkIndex += 1) {
    const spark = document.createElement("span");
    const angle = sparkIndex * 30;
    spark.style.setProperty("--spark-angle", `${angle}deg`);
    burst.appendChild(spark);
  }

  fireworks.appendChild(burst);

  burst.addEventListener("animationend", () => {
    burst.remove();
  });
}

function startFireworks() {
  if (fireworksStarted) {
    return;
  }

  fireworksStarted = true;
  fireworks.classList.remove("hidden");

  function launchRandomFirework() {
    const x = 12 + Math.random() * 76;
    const y = 12 + Math.random() * 54;
    const color = fireworkColors[Math.floor(Math.random() * fireworkColors.length)];
    createFirework(x, y, color);
  }

  // Stagger several bursts so BINGO mode feels celebratory right away.
  for (let index = 0; index < 12; index += 1) {
    window.setTimeout(() => {
      if (!fireworksStarted) {
        return;
      }

      launchRandomFirework();
    }, index * 220);
  }

  // Keep launching bursts while the BINGO screen is showing.
  fireworksTimer = window.setInterval(launchRandomFirework, 650);
}

function stopFireworks() {
  fireworksStarted = false;
  window.clearInterval(fireworksTimer);
  fireworksTimer = null;
  fireworks.classList.add("hidden");

  document.querySelectorAll(".firework").forEach((burst) => {
    burst.remove();
  });
}

function updateCurrentNumberStyle(number) {
  const letter = number ? number.charAt(0) : "";

  currentNumberBadge.classList.remove(
    "letter-b",
    "letter-i",
    "letter-n",
    "letter-g",
    "letter-o"
  );

  if (!bingoLetters.includes(letter)) {
    return;
  }

  currentNumberBadge.classList.add(`letter-${letter.toLowerCase()}`);
}

function formatDisplayNumber(number) {
  if (!number) {
    return null;
  }

  const letter = number.charAt(0);
  const value = number.slice(1);

  if (!bingoLetters.includes(letter)) {
    return number;
  }

  return `${letter} ${value}`;
}

function showCurrentNumber(number) {
  currentNumber.innerHTML = "";
  currentNumber.classList.toggle("ready-number", !number);
  currentNumber.classList.remove("single-digit-b-number");

  if (!number) {
    currentNumber.textContent = "Ready";
    return;
  }

  const letter = number.charAt(0);
  const value = number.slice(1);
  const isSingleDigitBNumber = letter === "B" && value.length === 1;

  if (!bingoLetters.includes(letter)) {
    currentNumber.textContent = number;
    return;
  }

  currentNumber.classList.toggle("single-digit-b-number", isSingleDigitBNumber);

  const letterSpan = document.createElement("span");
  letterSpan.className = "display-number-letter";
  letterSpan.textContent = letter;

  if (letter === "I") {
    letterSpan.classList.add("display-number-letter-i");
  }

  const valueSpan = document.createElement("span");
  valueSpan.className = "display-number-value";
  valueSpan.textContent = value;

  currentNumber.append(letterSpan, valueSpan);
}

function getPatternCells(pattern) {
  if (patternCycles[pattern]) {
    const cycles = patternCycles[pattern];
    return cycles[patternCycleIndex % cycles.length];
  }

  return patternCells[pattern] || regularPatternCycles[0];
}

function updatePatternBoard(pattern) {
  const activeCells = new Set(getPatternCells(pattern));

  document.querySelectorAll(".pattern-board-cell").forEach((cell) => {
    const cellIndex = Number(cell.dataset.index);
    cell.classList.toggle("active", activeCells.has(cellIndex));
  });
}

function updateRecentCalls(calledNumbers) {
  const newestCalls = calledNumbers.slice(-10).reverse();
  recentCalls.innerHTML = "";

  if (newestCalls.length === 0) {
    const emptyItem = document.createElement("span");
    emptyItem.className = "recent-call-empty";
    emptyItem.textContent = "No calls yet";
    recentCalls.appendChild(emptyItem);
    return;
  }

  for (const number of newestCalls) {
    const letter = number.charAt(0).toLowerCase();
    const item = document.createElement("span");
    item.className = `recent-call recent-call-${letter}`;
    item.textContent = formatDisplayNumber(number);
    recentCalls.appendChild(item);
  }
}

function updateCalledBoard(calledNumbers) {
  const calledNumberSet = new Set(calledNumbers);
  calledBoard.classList.toggle("n-column-disabled", patternsWithoutNColumn.has(currentPattern));

  document.querySelectorAll(".called-board-ball").forEach((ball) => {
    ball.classList.toggle("called", calledNumberSet.has(ball.dataset.number));
  });
}

function updateDisplayMode(displayMode) {
  const mode = displayMode || "main";

  displayScreen.classList.remove(
    "display-mode-main",
    "display-mode-number",
    "display-mode-pattern",
    "display-mode-recent",
    "display-mode-number-recent",
    "display-mode-board"
  );
  displayScreen.classList.add(`display-mode-${mode}`);
}

function updateDisplay(state) {
  displayAudio.handleState(state);

  if (state.showBingo) {
    numberView.classList.add("hidden");
    welcomeView.classList.add("hidden");
    bingoView.classList.remove("hidden");
    startFireworks();
    return;
  }

  if (state.showWelcome) {
    const welcomeContent = state.welcomeContent || {};

    numberView.classList.add("hidden");
    bingoView.classList.add("hidden");
    welcomeView.classList.remove("hidden");
    welcomeTitle.textContent = welcomeContent.title || "Bingo Night";
    welcomeMessage.textContent = welcomeContent.message || "Thanks for joining us. Good luck!";
    startFireworks();
    return;
  }

  stopFireworks();
  bingoView.classList.add("hidden");
  welcomeView.classList.add("hidden");
  numberView.classList.remove("hidden");
  updateDisplayMode(state.displayMode);

  showCurrentNumber(state.currentNumber);
  updateCurrentNumberStyle(state.currentNumber);
  const nextPattern = state.pattern || "Regular Bingo";

  if (nextPattern !== currentPattern) {
    patternCycleIndex = 0;
  }

  currentPattern = nextPattern;
  displayPattern.textContent = currentPattern;
  patternBoardTitle.textContent = state.displayMode === "pattern" ? currentPattern : "Winning Card";
  patternNotes.textContent = patternNotesByName[currentPattern] || "Match the highlighted winning shape.";
  updatePatternBoard(currentPattern);
  updateRecentCalls(state.calledNumbers);
  updateCalledBoard(state.calledNumbers);
}

function updateFullscreenButton() {
  if (!fullscreenEnabledByUrl || !document.fullscreenEnabled) {
    return;
  }

  fullscreenButton.classList.remove("hidden");
  fullscreenButton.textContent = document.fullscreenElement ? "Exit Fullscreen" : "Enter Fullscreen";
}

socket.on("state:update", updateDisplay);
socket.on("sound:recall-number", (recall) => {
  displayAudio.handleRecall(recall);
});

fullscreenButton.addEventListener("click", () => {
  if (document.fullscreenElement) {
    document.exitFullscreen();
    return;
  }

  document.documentElement.requestFullscreen();
});

document.addEventListener("fullscreenchange", updateFullscreenButton);
updateFullscreenButton();

window.setInterval(() => {
  patternCycleIndex += 1;
  updatePatternBoard(currentPattern);
}, 2200);
