const path = require("path");
const fs = require("fs");
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const saveDirectory = path.join(__dirname, "data");
const saveFilePath = path.join(saveDirectory, "game-state.json");
const bingoPatterns = [
  "Regular Bingo",
  "Hard Line No Space",
  "Double Bingo",
  "Corners",
  "Four Corners or Inner Corners",
  "X",
  "Checkbox",
  "Postage Stamp",
  "Two Postage Stamps",
  "Floating Postage Stamp",
  "Floating Two Postage Stamps",
  "Picture Frame",
  "Box",
  "Blackout"
];
const displayModes = [
  "main",
  "number",
  "pattern",
  "recent",
  "number-recent",
  "board"
];
const defaultSoundSettings = {
  callSound: true,
  bingoSound: true,
  voiceCall: false
};
const defaultWelcomeContent = {
  title: "Welcome to Bingo Night",
  message: "Thanks for joining us. Good luck!"
};
const soundSettingNames = Object.keys(defaultSoundSettings);
const bingoColumns = [
  { letter: "B", start: 1, end: 15 },
  { letter: "I", start: 16, end: 30 },
  { letter: "N", start: 31, end: 45 },
  { letter: "G", start: 46, end: 60 },
  { letter: "O", start: 61, end: 75 }
];
const bingoNumbers = bingoColumns.flatMap((column) => {
  const numbers = [];

  for (let value = column.start; value <= column.end; value += 1) {
    numbers.push(`${column.letter}${value}`);
  }

  return numbers;
});
const patternsWithoutNColumn = new Set([
  "Corners",
  "Four Corners or Inner Corners",
  "X",
  "Checkbox",
  "Postage Stamp",
  "Two Postage Stamps"
]);

function isNumberAllowedForPattern(number, pattern) {
  return !(patternsWithoutNColumn.has(pattern) && number.startsWith("N"));
}

// Serve the plain HTML, CSS, and browser JavaScript files from /public.
// Disable browser caching so display/admin pages pick up style changes quickly.
app.use(express.static(path.join(__dirname, "public"), {
  etag: false,
  lastModified: false,
  setHeaders: (res) => {
    res.setHeader("Cache-Control", "no-store");
  }
}));

// Keep route names friendly and explicit for the two app pages.
app.get("/", (req, res) => {
  res.redirect("/display");
});

app.get("/display", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "display.html"));
});

app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

// Game state lives in memory while the app runs, then saves to disk after changes.
const gameState = {
  calledNumbers: [],
  showBingo: false,
  showWelcome: false,
  pattern: "Regular Bingo",
  displayMode: "main",
  soundSettings: { ...defaultSoundSettings },
  welcomeContent: { ...defaultWelcomeContent }
};

function getDefaultGameState() {
  return {
    calledNumbers: [],
    showBingo: false,
    showWelcome: false,
    pattern: "Regular Bingo",
    displayMode: "main",
    soundSettings: { ...defaultSoundSettings },
    welcomeContent: { ...defaultWelcomeContent }
  };
}

function cleanText(value, fallback, maxLength) {
  if (typeof value !== "string") {
    return fallback;
  }

  const cleanedValue = value.trim();
  return cleanedValue ? cleanedValue.slice(0, maxLength) : fallback;
}

function getCleanWelcomeContent(content = {}) {
  return {
    title: cleanText(content.title, defaultWelcomeContent.title, 80),
    message: cleanText(content.message, defaultWelcomeContent.message, 180)
  };
}

function loadSavedGameState() {
  if (!fs.existsSync(saveFilePath)) {
    return;
  }

  try {
    const savedState = JSON.parse(fs.readFileSync(saveFilePath, "utf8"));
    const savedCalledNumbers = Array.isArray(savedState.calledNumbers) ? savedState.calledNumbers : [];

    gameState.calledNumbers = savedCalledNumbers.filter((number, index) => {
      return bingoNumbers.includes(number) && savedCalledNumbers.indexOf(number) === index;
    });
    gameState.showBingo = savedState.showBingo === true;
    gameState.showWelcome = savedState.showWelcome === true && !gameState.showBingo;
    gameState.pattern = bingoPatterns.includes(savedState.pattern) ? savedState.pattern : "Regular Bingo";
    gameState.displayMode = displayModes.includes(savedState.displayMode) ? savedState.displayMode : "main";
    gameState.welcomeContent = getCleanWelcomeContent(savedState.welcomeContent);
    gameState.soundSettings = { ...defaultSoundSettings };

    for (const setting of soundSettingNames) {
      if (typeof savedState.soundSettings?.[setting] === "boolean") {
        gameState.soundSettings[setting] = savedState.soundSettings[setting];
      }
    }
  } catch (error) {
    console.warn("Could not load saved game state. Starting fresh.");
  }
}

function saveGameState() {
  fs.mkdirSync(saveDirectory, { recursive: true });
  fs.writeFileSync(saveFilePath, JSON.stringify(getPublicState(), null, 2));
}

function updateGameState(changes) {
  Object.assign(gameState, changes);
  saveGameState();
  sendStateToEveryone();
}

function getPublicState() {
  const currentNumber = gameState.calledNumbers.at(-1) || null;
  const previousNumber = gameState.calledNumbers.at(-2) || null;

  return {
    calledNumbers: gameState.calledNumbers,
    currentNumber,
    previousNumber,
    showBingo: gameState.showBingo,
    showWelcome: gameState.showWelcome,
    pattern: gameState.pattern,
    displayMode: gameState.displayMode,
    soundSettings: gameState.soundSettings,
    welcomeContent: gameState.welcomeContent
  };
}

function sendStateToEveryone() {
  io.emit("state:update", getPublicState());
}

loadSavedGameState();

io.on("connection", (socket) => {
  // Send the latest state as soon as a page connects.
  socket.emit("state:update", getPublicState());

  socket.on("number:call", (number) => {
    if (
      !bingoNumbers.includes(number) ||
      gameState.calledNumbers.includes(number) ||
      !isNumberAllowedForPattern(number, gameState.pattern)
    ) {
      return;
    }

    updateGameState({
      calledNumbers: [...gameState.calledNumbers, number],
      showBingo: false,
      showWelcome: false
    });
  });

  socket.on("number:call-random", () => {
    const remainingNumbers = bingoNumbers.filter((number) => {
      return !gameState.calledNumbers.includes(number) && isNumberAllowedForPattern(number, gameState.pattern);
    });

    if (remainingNumbers.length === 0) {
      return;
    }

    const randomIndex = Math.floor(Math.random() * remainingNumbers.length);
    updateGameState({
      calledNumbers: [...gameState.calledNumbers, remainingNumbers[randomIndex]],
      showBingo: false,
      showWelcome: false
    });
  });

  socket.on("number:uncall", (number) => {
    if (!bingoNumbers.includes(number) || !gameState.calledNumbers.includes(number)) {
      return;
    }

    updateGameState({
      calledNumbers: gameState.calledNumbers.filter((calledNumber) => {
        return calledNumber !== number;
      }),
      showBingo: false,
      showWelcome: false
    });
  });

  socket.on("game:undo", () => {
    updateGameState({
      calledNumbers: gameState.calledNumbers.slice(0, -1),
      showBingo: false,
      showWelcome: false
    });
  });

  socket.on("game:set-pattern", (pattern) => {
    if (!bingoPatterns.includes(pattern)) {
      return;
    }

    updateGameState({ pattern });
  });

  socket.on("display:set-mode", (displayMode) => {
    if (!displayModes.includes(displayMode)) {
      return;
    }

    updateGameState({ displayMode });
  });

  socket.on("sound:update", ({ setting, enabled } = {}) => {
    if (!soundSettingNames.includes(setting) || typeof enabled !== "boolean") {
      return;
    }

    updateGameState({
      soundSettings: {
        ...gameState.soundSettings,
        [setting]: enabled
      }
    });
  });

  socket.on("sound:recall-number", () => {
    const currentNumber = gameState.calledNumbers.at(-1);

    if (!currentNumber) {
      return;
    }

    io.emit("sound:recall-number", {
      number: currentNumber,
      soundSettings: gameState.soundSettings
    });
  });

  socket.on("game:show-bingo", () => {
    updateGameState({
      showBingo: true,
      showWelcome: false
    });
  });

  socket.on("welcome:show", () => {
    updateGameState({
      showBingo: false,
      showWelcome: true
    });
  });

  socket.on("welcome:hide", () => {
    updateGameState({ showWelcome: false });
  });

  socket.on("welcome:update-content", (content) => {
    updateGameState({
      welcomeContent: getCleanWelcomeContent(content)
    });
  });

  socket.on("game:resume", () => {
    updateGameState({
      showBingo: false,
      showWelcome: false
    });
  });

  socket.on("game:reset", () => {
    updateGameState({
      ...getDefaultGameState(),
      welcomeContent: gameState.welcomeContent
    });
  });
});

server.listen(PORT, () => {
  console.log(`Bingo Display is running at http://localhost:${PORT}`);
});
