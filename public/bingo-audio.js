(function () {
  const defaultSoundSettings = {
    callSound: true,
    bingoSound: true,
    voiceCall: false
  };

  window.createBingoAudioController = function createBingoAudioController({ enableButton } = {}) {
    let audioContext = null;
    let audioUnlocked = false;
    let hasReceivedState = false;
    let previousCalledNumbers = [];
    let previousShowBingo = false;
    let currentSoundSettings = { ...defaultSoundSettings };

    function hasAnySoundEnabled() {
      return currentSoundSettings.callSound || currentSoundSettings.bingoSound || currentSoundSettings.voiceCall;
    }

    function updateAudioButton() {
      if (!enableButton) {
        return;
      }

      enableButton.classList.toggle("hidden", audioUnlocked || !hasAnySoundEnabled());
    }

    function getAudioContext() {
      if (!audioContext) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;

        if (!AudioContextClass) {
          return null;
        }

        audioContext = new AudioContextClass();
      }

      return audioContext;
    }

    function playTone(frequency, startTime, duration, volume, type = "sine") {
      const context = getAudioContext();

      if (!context || !audioUnlocked) {
        return;
      }

      const oscillator = context.createOscillator();
      const gain = context.createGain();

      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, startTime);
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(startTime);
      oscillator.stop(startTime + duration + 0.04);
    }

    function playCallSound() {
      const context = getAudioContext();

      if (!context || !audioUnlocked) {
        return;
      }

      const now = context.currentTime;
      playTone(660, now, 0.13, 0.18, "triangle");
      playTone(880, now + 0.11, 0.16, 0.16, "triangle");
    }

    function playFireworkPop(startTime, frequency) {
      const context = getAudioContext();

      if (!context || !audioUnlocked) {
        return;
      }

      const noiseLength = Math.floor(context.sampleRate * 0.18);
      const noiseBuffer = context.createBuffer(1, noiseLength, context.sampleRate);
      const noiseData = noiseBuffer.getChannelData(0);

      for (let index = 0; index < noiseLength; index += 1) {
        noiseData[index] = (Math.random() * 2 - 1) * (1 - index / noiseLength);
      }

      const noise = context.createBufferSource();
      const noiseGain = context.createGain();
      const filter = context.createBiquadFilter();

      filter.type = "bandpass";
      filter.frequency.setValueAtTime(frequency, startTime);
      noiseGain.gain.setValueAtTime(0.0001, startTime);
      noiseGain.gain.exponentialRampToValueAtTime(0.2, startTime + 0.015);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.18);

      noise.buffer = noiseBuffer;
      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(context.destination);
      noise.start(startTime);
      noise.stop(startTime + 0.2);
    }

    function playBingoSound() {
      const context = getAudioContext();

      if (!context || !audioUnlocked) {
        return;
      }

      const now = context.currentTime;
      const notes = [523, 659, 784, 1046];

      notes.forEach((frequency, index) => {
        playTone(frequency, now + index * 0.12, 0.24, 0.18, "sine");
      });

      [900, 1250, 720, 1500, 1050].forEach((frequency, index) => {
        playFireworkPop(now + 0.18 + index * 0.14, frequency);
      });
    }

    function playNumberAudio(number, soundSettings) {
      if (soundSettings.callSound) {
        playCallSound();
      }

      if (soundSettings.voiceCall) {
        speakNumber(number);
      }
    }

    function speakNumber(number) {
      if (!audioUnlocked || !("speechSynthesis" in window) || !number) {
        return;
      }

      const letter = number.charAt(0);
      const value = number.slice(1);
      const utterance = new SpeechSynthesisUtterance(`${letter}, ${value}`);

      window.speechSynthesis.cancel();
      utterance.rate = 0.9;
      utterance.pitch = 1;
      utterance.volume = 1;
      window.speechSynthesis.speak(utterance);
    }

    async function unlockAudio() {
      const context = getAudioContext();

      if (context && context.state === "suspended") {
        await context.resume();
      }

      audioUnlocked = true;
      updateAudioButton();
    }

    function handleState(state) {
      const calledNumbers = state.calledNumbers || [];
      const nextSoundSettings = {
        ...defaultSoundSettings,
        ...(state.soundSettings || {})
      };
      const newestNumber = state.currentNumber;
      const isNewCall = hasReceivedState &&
        calledNumbers.length > previousCalledNumbers.length &&
        newestNumber !== previousCalledNumbers.at(-1);
      const isNewBingo = hasReceivedState && state.showBingo && !previousShowBingo;

      currentSoundSettings = nextSoundSettings;
      updateAudioButton();

      if (isNewCall) {
        playNumberAudio(newestNumber, currentSoundSettings);
      }

      if (isNewBingo && currentSoundSettings.bingoSound) {
        playBingoSound();
      }

      hasReceivedState = true;
      previousCalledNumbers = [...calledNumbers];
      previousShowBingo = state.showBingo;
    }

    function handleRecall({ number, soundSettings } = {}) {
      if (!number) {
        return;
      }

      currentSoundSettings = {
        ...currentSoundSettings,
        ...(soundSettings || {})
      };
      updateAudioButton();
      playNumberAudio(number, currentSoundSettings);
    }

    if (enableButton) {
      enableButton.addEventListener("click", () => {
        unlockAudio();
      });
    }

    updateAudioButton();

    return {
      handleState,
      handleRecall,
      unlockAudio
    };
  };
}());
