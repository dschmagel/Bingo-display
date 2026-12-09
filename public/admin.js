// Polling works through the church HTTPS sign-in proxy as well as the SSH tunnel.
const socket = io({ transports: ["polling"] });

const numberBoard = document.getElementById("numberBoard");
const adminCurrentNumber = document.getElementById("adminCurrentNumber");
const calledCount = document.getElementById("calledCount");
const callHistoryList = document.getElementById("callHistoryList");
const quickCallForm = document.getElementById("quickCallForm");
const quickCallInput = document.getElementById("quickCallInput");
const quickCallMessage = document.getElementById("quickCallMessage");
const patternSelect = document.getElementById("patternSelect");
const displayModeSelect = document.getElementById("displayModeSelect");
const undoButton = document.getElementById("undoButton");
const bingoButton = document.getElementById("bingoButton");
const resumeButton = document.getElementById("resumeButton");
const resetButton = document.getElementById("resetButton");
const darkModeToggle = document.getElementById("darkModeToggle");
const correctionModeButton = document.getElementById("correctionModeButton");
const randomCallButton = document.getElementById("randomCallButton");
const welcomeButton = document.getElementById("welcomeButton");
const editWelcomeButton = document.getElementById("editWelcomeButton");
const callSoundToggle = document.getElementById("callSoundToggle");
const voiceCallToggle = document.getElementById("voiceCallToggle");
const bingoSoundToggle = document.getElementById("bingoSoundToggle");
const enableAdminAudioButton = document.getElementById("enableAdminAudioButton");
const recallNumberButton = document.getElementById("recallNumberButton");
const welcomeDialog = document.getElementById("welcomeDialog");
const welcomeForm = document.getElementById("welcomeForm");
const welcomeTitleInput = document.getElementById("welcomeTitleInput");
const welcomeMessageInput = document.getElementById("welcomeMessageInput");
const closeWelcomeDialogButton = document.getElementById("closeWelcomeDialogButton");
const cancelWelcomeButton = document.getElementById("cancelWelcomeButton");
const adminAudio = window.createBingoAudioController({
  enableButton: enableAdminAudioButton
});

const darkModeStorageKey = "bingoAdminDarkMode";
const totalBingoNumbers = 75;
let correctionMode = false;
let latestCalledNumbers = [];
let currentPattern = "Regular Bingo";
let currentSoundSettings = {
  callSound: true,
  bingoSound: true,
  voiceCall: false
};
let currentWelcomeContent = {
  title: "Bingo Night",
  message: "Thanks for joining us. Good luck!"
};

const bingoColumns = [
  { letter: "B", start: 1, end: 15 },
  { letter: "I", start: 16, end: 30 },
  { letter: "N", start: 31, end: 45 },
  { letter: "G", start: 46, end: 60 },
  { letter: "O", start: 61, end: 75 }
];
const validBingoNumbers = new Set();
const patternsWithoutNColumn = new Set([
  "Corners",
  "Four Corners or Inner Corners",
  "X",
  "Checkbox",
  "Postage Stamp",
  "Two Postage Stamps"
]);

// Create all number buttons once. Socket updates will change their state.
for (const column of bingoColumns) {
  const group = document.createElement("section");
  group.className = `number-group number-group-${column.letter.toLowerCase()}`;

  const heading = document.createElement("h2");
  heading.textContent = column.letter;
  group.appendChild(heading);

  const grid = document.createElement("div");
  grid.className = "number-grid";

  for (let value = column.start; value <= column.end; value += 1) {
    const number = `${column.letter}${value}`;
    validBingoNumbers.add(number);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "number-button";
    button.textContent = number;
    button.dataset.number = number;
    button.addEventListener("click", () => {
      if (button.classList.contains("called") && correctionMode) {
        socket.emit("number:uncall", number);
        return;
      }

      socket.emit("number:call", number);
    });
    grid.appendChild(button);
  }

  group.appendChild(grid);
  numberBoard.appendChild(group);
}

function setDarkMode(isDarkMode) {
  document.body.classList.toggle("dark-mode", isDarkMode);
  darkModeToggle.checked = isDarkMode;
  localStorage.setItem(darkModeStorageKey, isDarkMode ? "true" : "false");
}

function setCorrectionMode(isCorrectionMode) {
  correctionMode = isCorrectionMode;
  document.body.classList.toggle("correction-mode", correctionMode);
  correctionModeButton.classList.toggle("active", correctionMode);
  correctionModeButton.setAttribute("aria-pressed", correctionMode ? "true" : "false");
  updateNumberButtons(latestCalledNumbers);
}

function isNColumnDisabled(pattern) {
  return patternsWithoutNColumn.has(pattern);
}

function isNumberDisabledForPattern(number, pattern) {
  return isNColumnDisabled(pattern) && number.startsWith("N");
}

function updateCallHistory(calledNumbers) {
  const recentCalls = calledNumbers.slice(-10).reverse();
  calledCount.textContent = calledNumbers.length;
  callHistoryList.innerHTML = "";

  if (recentCalls.length === 0) {
    const emptyItem = document.createElement("li");
    emptyItem.className = "empty-history";
    emptyItem.textContent = "No numbers called yet";
    callHistoryList.appendChild(emptyItem);
    return;
  }

  for (const number of recentCalls) {
    const item = document.createElement("li");
    item.textContent = number;
    callHistoryList.appendChild(item);
  }
}

function normalizeQuickCallInput(value) {
  const cleanedValue = value.trim().toUpperCase().replace(/\s+/g, "");
  const numberOnlyMatch = cleanedValue.match(/^[0-9]{1,2}$/);

  if (numberOnlyMatch) {
    const numericValue = Number(cleanedValue);
    const column = bingoColumns.find((bingoColumn) => {
      return numericValue >= bingoColumn.start && numericValue <= bingoColumn.end;
    });

    return column ? `${column.letter}${numericValue}` : "";
  }

  const letterAndNumberMatch = cleanedValue.match(/^([BINGO])([0-9]{1,2})$/);

  if (!letterAndNumberMatch) {
    return "";
  }

  return `${letterAndNumberMatch[1]}${Number(letterAndNumberMatch[2])}`;
}

function setQuickCallMessage(message, isError) {
  quickCallMessage.textContent = message;
  quickCallMessage.classList.toggle("error", isError);
}

function updateNumberButtons(calledNumbers) {
  const calledNumberSet = new Set(calledNumbers);
  const nColumnDisabled = isNColumnDisabled(currentPattern);

  document.body.classList.toggle("n-column-disabled", nColumnDisabled);

  document.querySelectorAll(".number-button").forEach((button) => {
    const isCalled = calledNumberSet.has(button.dataset.number);
    const isPatternDisabled = isNumberDisabledForPattern(button.dataset.number, currentPattern);
    const canCorrectCalledNumber = isCalled && correctionMode;
    button.disabled = (isPatternDisabled && !canCorrectCalledNumber) || (isCalled && !correctionMode);
    button.classList.toggle("called", isCalled);
    button.classList.toggle("pattern-disabled", isPatternDisabled);
  });
}

function updateAdmin(state) {
  adminAudio.handleState(state);
  latestCalledNumbers = state.calledNumbers;
  currentPattern = state.pattern || "Regular Bingo";
  currentSoundSettings = {
    ...currentSoundSettings,
    ...(state.soundSettings || {})
  };
  currentWelcomeContent = {
    ...currentWelcomeContent,
    ...(state.welcomeContent || {})
  };
  adminCurrentNumber.textContent = state.currentNumber || "None";
  patternSelect.value = currentPattern;
  displayModeSelect.value = state.displayMode || "main";
  callSoundToggle.checked = currentSoundSettings.callSound;
  voiceCallToggle.checked = currentSoundSettings.voiceCall;
  bingoSoundToggle.checked = currentSoundSettings.bingoSound;
  welcomeButton.textContent = state.showWelcome ? "Hide Announcement" : "Show Announcement";
  welcomeButton.classList.toggle("active", state.showWelcome);
  updateCallHistory(state.calledNumbers);
  updateNumberButtons(state.calledNumbers);

  undoButton.disabled = state.calledNumbers.length === 0;
  recallNumberButton.disabled = state.calledNumbers.length === 0;
  randomCallButton.disabled = state.calledNumbers.filter((number) => {
    return !isNumberDisabledForPattern(number, currentPattern);
  }).length >= (isNColumnDisabled(currentPattern) ? totalBingoNumbers - 15 : totalBingoNumbers);
  resumeButton.disabled = !state.showBingo && !state.showWelcome;
}

undoButton.addEventListener("click", () => {
  socket.emit("game:undo");
});

bingoButton.addEventListener("click", () => {
  socket.emit("game:show-bingo");
});

resumeButton.addEventListener("click", () => {
  socket.emit("game:resume");
});

resetButton.addEventListener("click", () => {
  const shouldReset = confirm("Reset the game and clear all called numbers?");

  if (shouldReset) {
    socket.emit("game:reset");
  }
});

darkModeToggle.addEventListener("change", () => {
  setDarkMode(darkModeToggle.checked);
});

correctionModeButton.addEventListener("click", () => {
  setCorrectionMode(!correctionMode);
});

randomCallButton.addEventListener("click", () => {
  socket.emit("number:call-random");
});

welcomeButton.addEventListener("click", () => {
  socket.emit(welcomeButton.classList.contains("active") ? "welcome:hide" : "welcome:show");
});

editWelcomeButton.addEventListener("click", () => {
  welcomeTitleInput.value = currentWelcomeContent.title;
  welcomeMessageInput.value = currentWelcomeContent.message;
  welcomeDialog.showModal();
  welcomeTitleInput.focus();
});

closeWelcomeDialogButton.addEventListener("click", () => {
  welcomeDialog.close();
});

cancelWelcomeButton.addEventListener("click", () => {
  welcomeDialog.close();
});

welcomeForm.addEventListener("submit", () => {
  socket.emit("welcome:update-content", {
    title: welcomeTitleInput.value,
    message: welcomeMessageInput.value
  });
  welcomeDialog.close();
});

patternSelect.addEventListener("change", () => {
  socket.emit("game:set-pattern", patternSelect.value);
});

displayModeSelect.addEventListener("change", () => {
  socket.emit("display:set-mode", displayModeSelect.value);
});

callSoundToggle.addEventListener("change", () => {
  socket.emit("sound:update", {
    setting: "callSound",
    enabled: callSoundToggle.checked
  });
});

voiceCallToggle.addEventListener("change", () => {
  socket.emit("sound:update", {
    setting: "voiceCall",
    enabled: voiceCallToggle.checked
  });
});

bingoSoundToggle.addEventListener("change", () => {
  socket.emit("sound:update", {
    setting: "bingoSound",
    enabled: bingoSoundToggle.checked
  });
});

recallNumberButton.addEventListener("click", () => {
  socket.emit("sound:recall-number");
});

quickCallForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const number = normalizeQuickCallInput(quickCallInput.value);

  if (!number || !validBingoNumbers.has(number)) {
    setQuickCallMessage("Enter a valid bingo number, like B7 or 7.", true);
    quickCallInput.select();
    return;
  }

  if (latestCalledNumbers.includes(number)) {
    setQuickCallMessage(`${number} was already called.`, true);
    quickCallInput.select();
    return;
  }

  if (isNumberDisabledForPattern(number, currentPattern)) {
    setQuickCallMessage(`N numbers are not used for ${currentPattern}.`, true);
    quickCallInput.select();
    return;
  }

  socket.emit("number:call", number);
  quickCallInput.value = "";
  setQuickCallMessage(`Called ${number}`, false);
});

setDarkMode(localStorage.getItem(darkModeStorageKey) === "true");
setCorrectionMode(false);

socket.on("state:update", updateAdmin);
socket.on("sound:recall-number", (recall) => {
  adminAudio.handleRecall(recall);
});
