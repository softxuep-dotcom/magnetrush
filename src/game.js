(() => {
  "use strict";

  let WIDTH = 640;
  const HEIGHT = 360;
  const TRACK_TOP = 72;
  const TRACK_BOTTOM = 304;
  const PLAYER_TRACK_RADIUS = 24;
  let PLAYER_X_ON_SCREEN = 145;
  const STORAGE_KEY = "magnet-rush-demo-v1";
  const TUTORIAL_LEVEL_COUNT = 10;
  const BASE_SPEED = 128;
  const POINTER_DRAG_SCALE = 0.82;
  const TOUCH_STEER_DRAG_SCALE = 1.08;
  const ATTRACT_REACH = 146;
  const COLLECT_REACH = 172;
  const PLAYER_COLLECT_RADIUS = 22;
  const COIN_COLLECT_RADIUS = 14;
  const KEY_COLLECT_RADIUS = 22;
  const PULSE_RADIUS = 152;
  const PULSE_COOLDOWN = 0.28;
  const PULSE_GOOD_POWER = 0.38;
  const PULSE_PERFECT_POWER = 0.66;
  const PULSE_SPEED_REWARD_POWER = 0.5;
  const PULSE_SPEED_REWARD_FORWARD = 0.12;
  const PULSE_GOOD_BOOST = 52;
  const PULSE_PERFECT_BOOST = 108;
  const FINISH_BONUS_COINS = 2;
  const LATE_DIFFICULTY_START_INDEX = 30;
  const UPCOMING_CONTROL_WINDOW = 260;
  const MOBILE_TUTORIAL_HINT_MS = 5200;
  const SLOW_SPEED = 76;
  const VERTICAL_ACCEL = 1320;
  const TOUCH_STEER_ACCEL = 1540;
  const KEYBOARD_VERTICAL_ACCEL = 980;
  const VERTICAL_DAMPING = 5.8;
  const TOUCH_STEER_DAMPING = 6.3;
  const VERTICAL_MAX_SPEED = 285;
  const TOUCH_STEER_MAX_SPEED = 330;
  const POINTER_FOLLOW_STIFFNESS = 22;
  const TOUCH_STEER_FOLLOW_STIFFNESS = 28;
  const URL_PARAMS = new URLSearchParams(window.location.search);
  const FORCE_TOUCH_CONTROLS = URL_PARAMS.has("touchControls");
  const HIDE_DEV_TOOLS = URL_PARAMS.has("release") || URL_PARAMS.get("dev") === "0";
  const PLATFORM_QUERY = (URL_PARAMS.get("platform") || "").toLowerCase();
  const MOCK_ADS = URL_PARAMS.get("mockAds") === "1";
  const COMMERCIAL_COOLDOWN_MS = 90000;
  const COMMERCIAL_LEVEL_INTERVAL = 3;
  const FIRST_COMMERCIAL_LEVEL_INDEX = 3;
  const REWARDED_EFFECT_ID = "volt";
  const SHOW_DEV_TOOLS =
    !HIDE_DEV_TOOLS &&
    (URL_PARAMS.has("dev") ||
      URL_PARAMS.get("debug") === "1" ||
      ["", "localhost", "127.0.0.1", "::1"].includes(window.location.hostname));
  const OVERLAY_MODE_CLASSES = ["title", "paused", "failed", "won", "complete", "levels", "settings", "effects"].map(kind => `overlay--${kind}`);

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d", { alpha: false });
  const gameFrame = document.querySelector(".game-frame");
  const overlay = document.getElementById("overlay");
  const overlayKicker = document.getElementById("overlayKicker");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayText = document.getElementById("overlayText");
  const resultSummary = document.getElementById("resultSummary");
  const resultStars = document.getElementById("resultStars");
  const resultCoins = document.getElementById("resultCoins");
  const resultTime = document.getElementById("resultTime");
  const resultBest = document.getElementById("resultBest");
  const levelSelectPanel = document.getElementById("levelSelectPanel");
  const levelSelectProgress = document.getElementById("levelSelectProgress");
  const levelSelectCoins = document.getElementById("levelSelectCoins");
  const levelGrid = document.getElementById("levelGrid");
  const settingsPanel = document.getElementById("settingsPanel");
  const sfxToggleButton = document.getElementById("sfxToggleButton");
  const musicToggleButton = document.getElementById("musicToggleButton");
  const skinPanel = document.getElementById("skinPanel");
  const skinStarProgress = document.getElementById("skinStarProgress");
  const skinCoinBank = document.getElementById("skinCoinBank");
  const skinGrid = document.getElementById("skinGrid");
  const primaryButton = document.getElementById("primaryButton");
  const secondaryButton = document.getElementById("secondaryButton");
  const tertiaryButton = document.getElementById("tertiaryButton");
  const quaternaryButton = document.getElementById("quaternaryButton");
  const quinaryButton = document.getElementById("quinaryButton");
  const pauseButton = document.getElementById("pauseButton");
  const soundButton = document.getElementById("soundButton");
  const levelLabel = document.getElementById("levelLabel");
  const objectiveLabel = document.getElementById("objectiveLabel");
  const coinLabel = document.getElementById("coinLabel");
  const jumpInput = document.getElementById("jumpInput");
  const jumpButton = document.getElementById("jumpButton");
  const mobileControls = document.getElementById("mobileControls");
  const mobileAttractButton = document.getElementById("mobileAttractButton");
  const mobilePulseButton = document.getElementById("mobilePulseButton");
  const controlHint = document.getElementById("controlHint");
  const toastEl = document.getElementById("toast");

  const Platform = (() => {
    const delay = ms => new Promise(resolve => window.setTimeout(resolve, ms));
    const platformAliases = {
      crazy: "crazygames",
      crazygame: "crazygames",
      crazygames: "crazygames",
      poki: "poki"
    };

    function callMaybe(fn, fallback) {
      try {
        return Promise.resolve(typeof fn === "function" ? fn() : fallback);
      } catch {
        return Promise.resolve(fallback);
      }
    }

    function crazySdk() {
      return window.CrazyGames?.SDK ?? null;
    }

    function requestCrazyAd(type) {
      const sdk = crazySdk();
      const requestAd = sdk?.ad?.requestAd;
      if (typeof requestAd !== "function") return Promise.resolve(type === "rewarded" ? false : undefined);

      return new Promise(resolve => {
        let settled = false;
        const finish = value => {
          if (settled) return;
          settled = true;
          resolve(value);
        };
        const callbacks = {
          adStarted: () => {},
          adError: () => finish(false),
          adFinished: () => finish(type === "rewarded" ? true : undefined)
        };

        try {
          const maybePromise = requestAd.call(sdk.ad, type, callbacks);
          if (maybePromise?.then) {
            maybePromise
              .then(() => finish(type === "rewarded" ? true : undefined))
              .catch(() => finish(false));
          }
        } catch {
          finish(false);
        }

        window.setTimeout(() => finish(type === "rewarded" ? false : undefined), 120000);
      });
    }

    const adapters = {
      poki: {
        id: "poki",
        name: "Poki",
        available: () => Boolean(window.PokiSDK),
        gameLoadingFinished: () => window.PokiSDK?.gameLoadingFinished?.(),
        gameplayStart: () => window.PokiSDK?.gameplayStart?.(),
        gameplayStop: () => window.PokiSDK?.gameplayStop?.(),
        commercialBreak: () => window.PokiSDK?.commercialBreak?.(),
        rewardedBreak: () => window.PokiSDK?.rewardedBreak?.()
      },
      crazygames: {
        id: "crazygames",
        name: "CrazyGames",
        available: () => Boolean(crazySdk()),
        gameLoadingFinished: () => crazySdk()?.game?.loadingStop?.(),
        gameplayStart: () => crazySdk()?.game?.gameplayStart?.(),
        gameplayStop: () => crazySdk()?.game?.gameplayStop?.(),
        commercialBreak: () => requestCrazyAd("midgame"),
        rewardedBreak: () => requestCrazyAd("rewarded")
      },
      mock: {
        id: "mock",
        name: "Mock Ads",
        available: () => true,
        gameLoadingFinished: () => undefined,
        gameplayStart: () => undefined,
        gameplayStop: () => undefined,
        commercialBreak: () => delay(650),
        rewardedBreak: () => delay(650).then(() => true)
      },
      local: {
        id: "local",
        name: "Local",
        available: () => true,
        gameLoadingFinished: () => undefined,
        gameplayStart: () => undefined,
        gameplayStop: () => undefined,
        commercialBreak: () => undefined,
        rewardedBreak: () => false
      }
    };

    function selectAdapter() {
      if (MOCK_ADS) return adapters.mock;
      const requestedAdapterId = platformAliases[PLATFORM_QUERY] ?? PLATFORM_QUERY;
      if (requestedAdapterId && adapters[requestedAdapterId]) return adapters[requestedAdapterId];
      if (adapters.poki.available()) return adapters.poki;
      if (adapters.crazygames.available()) return adapters.crazygames;
      return adapters.local;
    }

    const adapter = selectAdapter();

    return {
      id: adapter.id,
      name: adapter.name,
      gameLoadingFinished: () => callMaybe(adapter.gameLoadingFinished),
      gameplayStart: () => callMaybe(adapter.gameplayStart),
      gameplayStop: () => callMaybe(adapter.gameplayStop),
      commercialBreak: reason => callMaybe(() => adapter.commercialBreak(reason)),
      rewardedBreak: reason => callMaybe(() => adapter.rewardedBreak(reason), false).then(Boolean)
    };
  })();

  const ASSET_MANIFEST = {
    images: {
      gameplay: "assets/images/atlases/gameplay.png",
      vfx: "assets/images/atlases/vfx.png",
      effectClassic: "assets/images/effects/effect_classic_spark.png",
      effectFrost: "assets/images/effects/effect_frost_crystal.png",
      effectNeon: "assets/images/effects/effect_neon_bolt.png",
      effectGold: "assets/images/effects/effect_gold_star.png",
      track1: "assets/images/tracks/chapter_01_track_scene_loop.png",
      loading: "assets/images/thumbnails/loading_background.png"
    },
    atlases: {
      gameplay: "assets/images/atlases/gameplay.json",
      vfx: "assets/images/atlases/vfx.json"
    },
    audio: {
      uiClick: "assets/audio/sfx/ui_click.ogg",
      uiBack: "assets/audio/sfx/ui_back.ogg",
      attractStart: "assets/audio/sfx/magnet_attract_start.ogg",
      attractLoop: "assets/audio/sfx/magnet_attract_loop.ogg",
      pulse: "assets/audio/sfx/magnet_release.ogg",
      coin1: "assets/audio/sfx/coin_pickup_01.ogg",
      coin2: "assets/audio/sfx/coin_pickup_02.ogg",
      key: "assets/audio/sfx/key_pickup.ogg",
      gateOpen: "assets/audio/sfx/gate_open.ogg",
      gateLocked: "assets/audio/sfx/gate_locked.ogg",
      scrapHit: "assets/audio/sfx/scrap_hit.ogg",
      scrapThrow: "assets/audio/sfx/scrap_throw.ogg",
      bombWarning: "assets/audio/sfx/bomb_warning.ogg",
      bombFail: "assets/audio/sfx/bomb_fail.ogg",
      spikeFail: "assets/audio/sfx/spike_fail.ogg",
      spring: "assets/audio/sfx/spring_boost.ogg",
      boost: "assets/audio/sfx/boost_pad.ogg",
      portalEnter: "assets/audio/sfx/portal_enter.ogg",
      portalExit: "assets/audio/sfx/portal_exit.ogg",
      levelStart: "assets/audio/sfx/level_start.ogg",
      levelClear: "assets/audio/sfx/level_clear.ogg",
      retry: "assets/audio/sfx/retry.ogg",
      chaseWarningLoop: "assets/audio/sfx/chase_warning_loop.ogg",
      bossIntro: "assets/audio/sfx/boss_intro.ogg",
      starCount: "assets/audio/sfx/star_count.ogg",
      skinUnlock: "assets/audio/sfx/skin_unlock.ogg",
      music: "assets/audio/music/background_loop.ogg"
    }
  };

  const resources = {
    images: {},
    atlases: {},
    audio: {},
    ready: false
  };

  const LEVELS = [
    {
      name: "Tutorial 1: Move",
      objective: "Follow the coin path.",
      length: 980,
      spawn: { x: 80, y: 188 },
      tutorialCues: ["gesture"],
      tip: {
        touch: "Swipe up and down on the left side. Follow the coin path. No magnet needed yet.",
        desktop: "Use W/S or Arrow keys to follow the coin line. Mouse players can hold-drag to steer."
      },
      items: [
        coin(240, 188), coin(300, 158), coin(360, 128),
        coin(450, 128), coin(545, 188), coin(630, 238),
        coin(720, 238), coin(820, 188)
      ]
    },
    {
      name: "Tutorial 2: Pull",
      objective: "Hold magnet to pull coins.",
      length: 1040,
      spawn: { x: 80, y: 185 },
      tutorialCues: ["attract"],
      tip: {
        touch: "Hold Attract in the lower left; coins will fly to you. No repulse needed yet.",
        desktop: "Hold mouse or Space; nearby coins will fly to you."
      },
      items: [
        coin(250, 130), coin(295, 130), coin(340, 130),
        coin(520, 242), coin(565, 242), coin(610, 242),
        coin(780, 185), coin(830, 185), coin(880, 185)
      ]
    },
    {
      name: "Tutorial 3: Release",
      objective: "Repulse the scrap before contact.",
      length: 1160,
      spawn: { x: 80, y: 184 },
      tutorialCues: ["pulse"],
      tip: {
        touch: "Tap Repulse as you near scrap. You do not need to attract first.",
        desktop: "Press X near the blue scrap to repulse it. No pull needed."
      },
      items: [
        coin(240, 184), coin(290, 184), scrap(560, 184),
        coin(760, 184), coin(820, 154), coin(880, 154)
      ]
    },
    {
      name: "Tutorial 4: Key",
      objective: "Pull the key, then pass the gate.",
      length: 1320,
      spawn: { x: 80, y: 198 },
      tutorialCues: ["attract"],
      tip: {
        touch: "Keys are metal too. Hold Attract to pull the key, then the gate opens.",
        desktop: "Keys are metal too. Hold to pull the key, then pass through the gate."
      },
      items: [
        coin(240, 216), coin(295, 216), key(470, 150),
        coin(600, 150), gate(790, 182), coin(960, 186),
        coin(1010, 186), coin(1100, 230), coin(1150, 230)
      ]
    },
    {
      name: "Tutorial 5: Dodge",
      objective: "Steer around the red spikes.",
      length: 1280,
      spawn: { x: 80, y: 244 },
      tutorialCues: ["gesture"],
      tip: {
        touch: "Red spikes cannot be attracted or repulsed. Swipe to a safe height and go around them.",
        desktop: "Red spikes are not magnetic. Steer to the safe lane and keep moving."
      },
      items: [
        coin(250, 238), coin(320, 216), coin(390, 188),
        coin(470, 150), spike(540, 248, 110),
        coin(680, 146), coin(735, 146), coin(850, 210),
        spike(980, 248, 90), coin(1100, 146)
      ]
    },
    {
      name: "Tutorial 6: Spring",
      objective: "Pulse beside a spring for a boost.",
      length: 1420,
      spawn: { x: 80, y: 220 },
      tutorialCues: ["pulse"],
      tip: {
        touch: "Yellow springs are safe. Tap Repulse near one to kick forward.",
        desktop: "Yellow springs are safe. Press X beside one for a forward boost."
      },
      items: [
        coin(240, 220), spring(420, 224), coin(560, 150),
        coin(610, 144), spring(760, 150), coin(900, 222),
        coin(950, 230), spring(1080, 222), coin(1230, 150)
      ]
    },
    {
      name: "Tutorial 7: Bomb",
      objective: "Repulse bombs before they touch you.",
      length: 1460,
      spawn: { x: 80, y: 184 },
      tutorialCues: ["pulse"],
      tip: {
        touch: "Bombs explode. Tap Repulse near them; do not attract them.",
        desktop: "Bombs explode on contact. Press X near one to repulse it."
      },
      items: [
        coin(240, 184), coin(290, 184), bomb(520, 184),
        coin(720, 224), coin(770, 232), coin(820, 224),
        bomb(1010, 138), coin(1180, 186), coin(1230, 186)
      ]
    },
    {
      name: "Tutorial 8: Portal",
      objective: "Enter a portal pair and read the exit.",
      length: 1500,
      spawn: { x: 80, y: 210 },
      tutorialCues: ["gesture"],
      tip: {
        touch: "Purple portals move you to their twin. Swipe into the first portal and avoid the red spikes.",
        desktop: "Purple portals move you to their twin. Steer into the first portal to skip the spikes."
      },
      items: [
        coin(240, 210), coin(295, 210), portal(420, 224, "a"),
        spike(590, 248, 180), portal(830, 132, "a"),
        coin(960, 132), coin(1010, 150), coin(1060, 168),
        coin(1240, 222), coin(1290, 222)
      ]
    },
    {
      name: "Tutorial 9: Boost",
      objective: "Ride boost pads, then steer out.",
      length: 1600,
      spawn: { x: 80, y: 216 },
      tutorialCues: ["gesture"],
      tip: {
        touch: "Green arrows boost you. Keep swiping after launch to correct your line.",
        desktop: "Boost pads launch you forward. Keep steering during the burst."
      },
      items: [
        boost(280, 224), coin(420, 168), coin(480, 148),
        boost(650, 148), coin(800, 228), spike(940, 248, 96),
        boost(1120, 222), coin(1280, 150), coin(1330, 150)
      ]
    },
    {
      name: "Tutorial 10: First Mix",
      objective: "Combine pull, pulse, key, and dodge.",
      length: 1720,
      spawn: { x: 80, y: 188 },
      tutorialCues: ["gesture", "attract", "pulse"],
      tip: {
        touch: "Quick check: attract coins and the key, repulse scrap, and dodge red spikes.",
        desktop: "Quick check: pull coins and the key, release scrap, and steer around spikes."
      },
      items: [
        coin(240, 132), coin(285, 132), scrap(480, 188),
        key(650, 232), coin(745, 232), gate(880, 182),
        spike(1060, 248, 86), spring(1220, 218),
        coin(1360, 132), coin(1410, 132)
      ]
    },
    {
      name: "Skill 11: Scrap Timing",
      objective: "Repulse scrap without losing speed.",
      theme: "scrap-pulse",
      magnetQuestion: "When should the player repulse scrap for a good or perfect hit?",
      routeNotes: {
        safe: "Stay high after the first scrap and skip the low greedy coins.",
        greedy: "Dip for the low coins, then pulse the second scrap late.",
        expert: "Hold the middle line and perfect-pulse all three scrap pieces."
      },
      length: 1680,
      spawn: { x: 80, y: 184 },
      tip: "Pulse close to scrap for a stronger hit and a little speed.",
      items: [
        coin(230, 184), coin(285, 184), scrap(500, 184),
        coin(650, 144), coin(700, 132), scrap(850, 224),
        coin(955, 224), coin(1005, 224), spike(1135, 270, 78),
        scrap(1300, 148), coin(1450, 148), coin(1500, 148)
      ]
    },
    {
      name: "Skill 12: Risk Coins",
      objective: "Grab coins without dragging bombs in.",
      theme: "bomb-risk",
      magnetQuestion: "Are the extra coins worth attracting near a bomb?",
      routeNotes: {
        safe: "Take the upper coin line and leave the lower bomb pockets alone.",
        greedy: "Short-attract the bomb-side coins, then pulse the bomb away.",
        expert: "Use one tight pulse to keep momentum through both bomb pockets."
      },
      length: 1760,
      spawn: { x: 80, y: 176 },
      tip: "Short pulls are safer around bombs. Long holds turn rewards into danger.",
      items: [
        coin(235, 132), coin(285, 132), bomb(430, 220),
        coin(390, 220), coin(475, 220), spike(610, 270, 84),
        coin(760, 132), coin(850, 132), coin(940, 132),
        coin(830, 224), bomb(895, 224), coin(960, 224),
        scrap(1110, 222), coin(1235, 224),
        bomb(1370, 224), coin(1425, 224), coin(1560, 148)
      ]
    },
    {
      name: "Skill 13: Key Choice",
      objective: "Choose a key route, then pass the gate.",
      theme: "key-route",
      magnetQuestion: "Should the player take the safe key or risk the faster coin line?",
      routeNotes: {
        safe: "Stay low, pull the lower key, and open the gate cleanly.",
        greedy: "Take upper coins near the bomb, then drop back for the key.",
        expert: "Pull the key while crossing lanes and pulse the scrap before the gate."
      },
      length: 1860,
      spawn: { x: 80, y: 224 },
      tip: "The key is safe low. The rich line is high, but it sits near danger.",
      items: [
        coin(250, 224), key(420, 232), coin(300, 132),
        coin(350, 132), bomb(505, 132), coin(560, 132),
        scrap(700, 184), spike(820, 270, 84), gate(1000, 182),
        spring(1160, 224), coin(1320, 144), coin(1370, 132),
        scrap(1535, 224), coin(1680, 184)
      ]
    },
    {
      name: "Skill 14: Spring Rhythm",
      objective: "Pulse springs into the coin line.",
      theme: "spring-rhythm",
      magnetQuestion: "When should the player pulse a spring to catch the next route?",
      routeNotes: {
        safe: "Use the first and third springs and skip the tight high line.",
        greedy: "Chain the high coins after the second spring.",
        expert: "Perfect-pulse each spring to keep speed through the whole level."
      },
      length: 1840,
      spawn: { x: 80, y: 224 },
      tip: "Pulse beside a spring just before passing it. Good timing keeps the route alive.",
      items: [
        spring(300, 224), coin(455, 150), coin(505, 138),
        spring(650, 146), coin(800, 218), coin(850, 230),
        spike(980, 270, 86), spring(1125, 224), coin(1285, 148),
        coin(1335, 136), scrap(1480, 188), coin(1640, 188)
      ]
    },
    {
      name: "Skill 15: Magnet Check",
      objective: "Pull, pulse, dodge, and ride the exit.",
      theme: "core-combo",
      magnetQuestion: "Can the player combine attract, repulse, dodge, and momentum without panic?",
      routeNotes: {
        safe: "Collect the key low, open the gate, then use the spring to recover.",
        greedy: "Take the coin line near the bomb and pulse it away.",
        expert: "Use the boost-spring finish without slowing at the gate."
      },
      length: 2020,
      spawn: { x: 80, y: 188 },
      tip: "Mini test: short pull the key, pulse danger, dodge red, then use the exit boost.",
      items: [
        coin(240, 188), key(390, 232), coin(450, 132),
        bomb(560, 132), scrap(705, 188), gate(880, 182),
        spike(1030, 270, 88), coin(1160, 224), spring(1295, 224),
        coin(1440, 146), boost(1585, 224), bomb(1730, 224),
        coin(1870, 146), coin(1915, 146)
      ]
    },
    {
      name: "Switchback Pop",
      objective: "Portal high, recover low.",
      length: 2040,
      spawn: { x: 80, y: 208 },
      tip: "Portals change your lane. Drag gently after landing.",
      items: [
        portal(320, 230, "c"), coin(460, 128), portal(620, 128, "c"),
        spike(760, 270, 96), spring(910, 226), scrap(1060, 144),
        portal(1220, 132, "d"), bomb(1360, 220), portal(1510, 224, "d"),
        boost(1660, 218), coin(1810, 116), coin(1850, 116)
      ]
    },
    {
      name: "Treasure Gate",
      objective: "Take the risky coin line after the key.",
      length: 2100,
      spawn: { x: 80, y: 188 },
      tip: "Coins are tempting. The exit still matters.",
      items: [
        key(270, 118), coin(350, 138), coin(390, 158),
        spike(540, 270, 90), gate(720, 182), boost(850, 226),
        coin(990, 106), coin(1030, 126), coin(1070, 146),
        bomb(1220, 220), spring(1390, 136), scrap(1540, 220),
        gate(1720, 182), coin(1880, 126)
      ]
    },
    {
      name: "Pinball Run",
      objective: "Let boosts and springs carry the run.",
      length: 2120,
      spawn: { x: 80, y: 222 },
      tip: "This one is about rhythm: boost, pulse, spring.",
      items: [
        boost(260, 224), spring(430, 132), coin(540, 116),
        scrap(675, 220), boost(815, 220), spike(950, 270, 92),
        spring(1110, 134), bomb(1270, 224), portal(1430, 224, "e"),
        coin(1570, 118), portal(1710, 132, "e"), scrap(1880, 210)
      ]
    },
    {
      name: "Magnet Maze",
      objective: "Pick a clean path through mixed objects.",
      length: 2200,
      spawn: { x: 80, y: 180 },
      tip: "Do not attract everything. Pick your moments.",
      items: [
        coin(240, 120), scrap(360, 220), bomb(500, 132),
        portal(650, 226, "f"), spike(780, 270, 110), portal(960, 128, "f"),
        key(1090, 232), gate(1260, 182), boost(1395, 224),
        scrap(1535, 132), bomb(1680, 228), spring(1840, 142),
        coin(1990, 120), coin(2030, 120)
      ]
    },
    {
      name: "Combo Course",
      objective: "Clear a full combo course.",
      length: 2360,
      spawn: { x: 80, y: 194 },
      tip: "Everything is fair game: boost, portal, pulse, key.",
      items: [
        coin(240, 120), boost(360, 226), bomb(520, 134),
        key(675, 232), spike(820, 270, 96), portal(980, 128, "g"),
        scrap(1120, 224), portal(1290, 224, "g"), gate(1450, 182),
        spring(1600, 136), bomb(1760, 228), boost(1900, 222),
        scrap(2050, 150), coin(2190, 118), coin(2230, 118)
      ]
    },
    {
      name: "Boost Weave",
      objective: "Use boosts without drifting into spikes.",
      length: 2180,
      spawn: { x: 80, y: 204 },
      tip: "Boost pads are fast, but you still steer during the burst.",
      items: [
        boost(260, 224), coin(390, 124), scrap(525, 188),
        boost(690, 138), spike(835, 270, 90), coin(960, 232),
        boost(1090, 224), bomb(1235, 136), spring(1390, 218),
        scrap(1550, 154), coin(1740, 118), spike(1910, 270, 110)
      ]
    },
    {
      name: "Portal Drift",
      objective: "Land clean after a portal jump.",
      length: 2140,
      spawn: { x: 80, y: 182 },
      tip: "After a portal, drag lightly to settle into the new lane.",
      items: [
        coin(245, 132), portal(390, 218, "h"), spike(560, 270, 150),
        portal(760, 126, "h"), boost(900, 220), scrap(1045, 168),
        coin(1190, 118), bomb(1325, 228), spring(1490, 138),
        coin(1660, 232), spike(1840, 260, 115)
      ]
    },
    {
      name: "Fast Key",
      objective: "Boost through the lock after grabbing the key.",
      length: 2220,
      spawn: { x: 80, y: 198 },
      tip: "A boost after the key turns the gate into a timing check.",
      items: [
        key(300, 122), coin(380, 146), spike(535, 270, 86),
        boost(675, 226), gate(870, 182), scrap(1030, 224),
        portal(1190, 130, "i"), coin(1320, 116), portal(1485, 224, "i"),
        bomb(1640, 218), spring(1810, 140), coin(1990, 118)
      ]
    },
    {
      name: "Bomb Slalom",
      objective: "Pulse bombs away while staying on the coin line.",
      length: 2260,
      spawn: { x: 80, y: 184 },
      tip: "Long holds near bombs are dangerous. Tap, then release.",
      items: [
        coin(250, 126), bomb(390, 178), boost(540, 224),
        bomb(705, 126), coin(830, 230), spike(965, 270, 86),
        bomb(1125, 226), scrap(1280, 146), spring(1450, 222),
        boost(1620, 132), coin(1780, 118), spike(1980, 258, 120)
      ]
    },
    {
      name: "Spring Portal",
      objective: "Bounce into a portal route.",
      length: 2320,
      spawn: { x: 80, y: 222 },
      tip: "Spring kicks can line you up for portals.",
      items: [
        spring(285, 224), portal(460, 126, "j"), coin(600, 118),
        portal(760, 224, "j"), spike(910, 270, 100), boost(1060, 226),
        scrap(1220, 148), key(1370, 230), gate(1545, 182),
        bomb(1715, 132), coin(1880, 118), spring(2050, 220)
      ]
    },
    {
      name: "Two Lane Gate",
      objective: "Choose the safer lane after the gate.",
      length: 2300,
      spawn: { x: 80, y: 188 },
      tip: "The upper lane is faster; the lower lane is safer.",
      items: [
        key(280, 232), scrap(430, 144), boost(575, 224),
        gate(760, 182), coin(920, 116), spike(1030, 270, 120),
        portal(1210, 132, "k"), bomb(1370, 226), portal(1540, 226, "k"),
        spring(1700, 136), scrap(1860, 218), coin(2060, 120)
      ]
    },
    {
      name: "Coin Storm",
      objective: "Collect a wide arc without losing control.",
      length: 2200,
      spawn: { x: 80, y: 180 },
      tip: "You do not need every coin. Follow the smoothest line.",
      items: [
        coin(240, 110), coin(280, 128), coin(320, 150), coin(360, 174),
        boost(515, 226), coin(660, 232), coin(700, 210), coin(740, 188),
        scrap(880, 138), spring(1040, 224), spike(1190, 270, 96),
        portal(1360, 126, "l"), coin(1510, 118), portal(1690, 226, "l"),
        bomb(1880, 182), coin(2040, 122)
      ]
    },
    {
      name: "Scrap Sweep",
      objective: "Clear a wall with one strong pulse.",
      length: 2360,
      spawn: { x: 80, y: 186 },
      tip: "Pull scrap into a cluster, then release before contact.",
      items: [
        scrap(330, 150), scrap(370, 190), coin(500, 232),
        boost(635, 224), scrap(790, 126), scrap(830, 166),
        scrap(870, 206), spike(1020, 270, 92), spring(1180, 138),
        bomb(1340, 228), key(1510, 118), gate(1700, 182),
        coin(1900, 120), coin(1940, 120)
      ]
    },
    {
      name: "Portal Sandwich",
      objective: "Teleport between two obstacle pockets.",
      length: 2380,
      spawn: { x: 80, y: 202 },
      tip: "Portals are safe only if the exit lane is clear.",
      items: [
        portal(310, 224, "m"), scrap(450, 136), bomb(560, 218),
        portal(730, 126, "m"), boost(880, 222), spike(1010, 270, 110),
        portal(1190, 132, "n"), coin(1340, 118), portal(1510, 226, "n"),
        scrap(1670, 218), spring(1840, 138), coin(2030, 120)
      ]
    },
    {
      name: "Chapter Chase",
      objective: "Escape the storm while clearing the combo.",
      length: 2460,
      spawn: { x: 80, y: 190 },
      tip: "Red chase walls mean move fast. Keep momentum or get caught.",
      chase: { startBehind: 104, speed: 126, catchup: 44, targetGap: 104, name: "Storm" },
      items: [
        boost(260, 226), bomb(430, 132), portal(600, 224, "o"),
        key(760, 118), portal(930, 132, "o"), spike(1070, 270, 96),
        gate(1240, 182), block(1395, 222), spring(1560, 138),
        boost(1730, 222), bomb(1900, 226), coin(2100, 120),
        coin(2140, 120), spike(2280, 260, 105)
      ]
    },
    {
      name: "High Road",
      objective: "Stay high through portals and springs.",
      length: 2400,
      spawn: { x: 80, y: 216 },
      tip: "The high route is quicker, but landing is tighter.",
      items: [
        spring(280, 224), coin(420, 112), portal(570, 126, "p"),
        spike(710, 270, 100), portal(900, 124, "p"), scrap(1040, 224),
        boost(1195, 136), bomb(1360, 230), coin(1510, 116),
        spring(1660, 220), portal(1810, 132, "q"), portal(2020, 226, "q")
      ]
    },
    {
      name: "Low Road",
      objective: "Thread the lower lane with short pulses.",
      length: 2440,
      spawn: { x: 80, y: 168 },
      tip: "Stay calm near the floor. Spikes punish panic drags.",
      items: [
        coin(250, 126), scrap(390, 220), spike(530, 270, 84),
        boost(680, 226), bomb(835, 132), key(980, 232),
        gate(1160, 182), portal(1320, 226, "r"), coin(1460, 118),
        portal(1640, 132, "r"), spring(1810, 222), scrap(1990, 150),
        boost(2170, 226)
      ]
    },
    {
      name: "Portal Chain",
      objective: "Read two portal pairs in a row.",
      length: 2520,
      spawn: { x: 80, y: 194 },
      tip: "Each portal pair has its own letter.",
      items: [
        boost(260, 226), portal(420, 226, "s"), spike(570, 270, 120),
        portal(760, 124, "s"), coin(900, 116), portal(1050, 132, "t"),
        scrap(1190, 222), portal(1380, 226, "t"), bomb(1540, 132),
        spring(1700, 222), key(1870, 118), gate(2050, 182),
        coin(2250, 120)
      ]
    },
    {
      name: "Boost Brake",
      objective: "Boost hard, then recover before hazards.",
      length: 2500,
      spawn: { x: 80, y: 206 },
      tip: "A pulse after a boost can stabilize the lane.",
      items: [
        boost(260, 226), boost(420, 226), spike(610, 270, 92),
        scrap(760, 130), coin(900, 230), spring(1040, 224),
        bomb(1210, 132), boost(1380, 136), portal(1540, 226, "u"),
        coin(1690, 116), portal(1860, 132, "u"), scrap(2040, 220),
        spike(2250, 270, 100)
      ]
    },
    {
      name: "Needle Thread",
      objective: "Take narrow openings without overpulling.",
      length: 2480,
      spawn: { x: 80, y: 188 },
      tip: "Tiny drags. Let the runner keep moving.",
      items: [
        coin(250, 118), spike(390, 270, 78), scrap(520, 224),
        boost(670, 136), spike(820, 258, 96), coin(960, 230),
        portal(1120, 126, "v"), bomb(1280, 222), portal(1450, 224, "v"),
        key(1620, 118), gate(1810, 182), spring(2000, 222),
        coin(2190, 120)
      ]
    },
    {
      name: "Lockstep",
      objective: "Carry the key through two fast choices.",
      length: 2560,
      spawn: { x: 80, y: 200 },
      tip: "Do not rush the key pickup; the gate comes quickly.",
      items: [
        coin(240, 126), key(390, 226), boost(540, 222),
        gate(720, 182), bomb(890, 130), portal(1050, 226, "w"),
        portal(1230, 130, "w"), spike(1370, 270, 100), gate(1545, 182),
        spring(1710, 222), scrap(1880, 144), boost(2060, 226),
        coin(2260, 118)
      ]
    },
    {
      name: "Bounce Vault",
      objective: "Vault over trouble with spring timing.",
      length: 2540,
      spawn: { x: 80, y: 222 },
      tip: "Springs are strongest when you release near them.",
      items: [
        spring(270, 224), spike(420, 270, 94), coin(560, 116),
        spring(710, 130), scrap(850, 224), bomb(1000, 226),
        boost(1160, 222), portal(1325, 126, "x"), spike(1460, 270, 115),
        portal(1660, 226, "x"), spring(1840, 136), coin(2020, 118),
        scrap(2200, 218)
      ]
    },
    {
      name: "Purple Shortcut",
      objective: "Use portals to skip a slow route.",
      length: 2600,
      spawn: { x: 80, y: 186 },
      tip: "The shortcut is optional, but it saves time.",
      items: [
        coin(250, 120), portal(400, 130, "y"), scrap(520, 220),
        spike(660, 270, 150), portal(870, 226, "y"), boost(1020, 222),
        key(1180, 118), gate(1360, 182), bomb(1525, 226),
        portal(1690, 132, "z"), coin(1840, 116), portal(2020, 226, "z"),
        spring(2220, 136)
      ]
    },
    {
      name: "Magnet Draft",
      objective: "Use moving metal as cover and risk.",
      length: 2620,
      spawn: { x: 80, y: 194 },
      tip: "Sometimes scrap is a shield, sometimes it is the problem.",
      items: [
        scrap(300, 142), coin(420, 226), boost(570, 224),
        scrap(730, 226), bomb(880, 130), spike(1020, 270, 90),
        spring(1165, 224), scrap(1320, 134), portal(1480, 226, "a1"),
        key(1620, 118), portal(1810, 132, "a1"), gate(1990, 182),
        coin(2200, 120), boost(2380, 226)
      ]
    },
    {
      name: "Combo Sprint",
      objective: "Outrun the pursuer through a fast lane.",
      length: 2700,
      spawn: { x: 80, y: 208 },
      tip: "The pursuer is visible from the left edge. Boosts buy space.",
      chase: { startBehind: 112, speed: 128, catchup: 52, targetGap: 106, name: "Pursuer" },
      items: [
        boost(260, 226), coin(400, 120), boost(540, 136),
        block(700, 222), spike(845, 270, 90), portal(1010, 226, "b1"),
        bomb(1160, 132), portal(1340, 126, "b1"), spring(1510, 224),
        key(1690, 118), gate(1870, 182), boost(2050, 226),
        scrap(2250, 150), coin(2460, 118)
      ]
    },
    {
      name: "Risk Coins",
      objective: "Choose safe finish or greedy coin route.",
      length: 2660,
      spawn: { x: 80, y: 186 },
      tip: "The greedy route is optional. Surviving is still a win.",
      items: [
        coin(240, 118), coin(280, 138), boost(430, 226),
        portal(590, 126, "c1"), coin(730, 112), coin(770, 132),
        portal(930, 226, "c1"), spike(1080, 270, 120), key(1230, 232),
        gate(1400, 182), bomb(1580, 130), spring(1760, 224),
        coin(1930, 110), coin(1970, 130), scrap(2180, 222),
        boost(2390, 226)
      ]
    },
    {
      name: "Portal Pinball",
      objective: "Bounce between pads and portals.",
      length: 2720,
      spawn: { x: 80, y: 220 },
      tip: "Do less. Let the toys throw you forward.",
      items: [
        spring(280, 224), portal(450, 126, "d1"), boost(600, 222),
        portal(780, 226, "d1"), scrap(930, 138), spring(1090, 224),
        portal(1260, 132, "e1"), bomb(1420, 226), portal(1600, 226, "e1"),
        boost(1770, 136), coin(1940, 118), spike(2110, 270, 100),
        spring(2320, 224), coin(2490, 118)
      ]
    },
    {
      name: "Bomb Gate",
      objective: "Unlock the gate while the boss closes in.",
      length: 2760,
      spawn: { x: 80, y: 188 },
      tip: "Boss chase plus bombs: tap-pulse, do not stall.",
      chase: { startBehind: 114, speed: 129, catchup: 58, targetGap: 104, name: "Boss" },
      items: [
        bomb(300, 130), key(445, 226), boost(590, 222),
        bomb(745, 226), gate(920, 182), spike(1060, 270, 90),
        portal(1220, 126, "f1"), scrap(1370, 224), portal(1550, 224, "f1"),
        spring(1730, 136), bomb(1900, 226), boost(2070, 222),
        coin(2280, 118), coin(2320, 118), scrap(2480, 150)
      ]
    },
    {
      name: "Boost Maze",
      objective: "Take boosts through staggered hazards.",
      length: 2800,
      spawn: { x: 80, y: 202 },
      tip: "Every boost has a recovery lane after it.",
      items: [
        boost(250, 226), spike(410, 270, 88), boost(560, 136),
        block(710, 224), coin(850, 118), boost(1000, 226),
        bomb(1160, 130), portal(1330, 226, "g1"), spike(1480, 270, 110),
        portal(1680, 126, "g1"), key(1840, 230), gate(2020, 182),
        spring(2200, 136), boost(2400, 226), coin(2600, 118)
      ]
    },
    {
      name: "Key Detour",
      objective: "Take a detour for the key, then return fast.",
      length: 2820,
      spawn: { x: 80, y: 190 },
      tip: "Portals can turn a detour into a shortcut.",
      items: [
        portal(300, 226, "h1"), coin(440, 118), key(590, 132),
        portal(760, 226, "h1"), boost(920, 224), gate(1090, 182),
        scrap(1240, 132), spike(1390, 270, 96), bomb(1550, 224),
        spring(1720, 136), portal(1890, 224, "i1"), coin(2040, 118),
        portal(2220, 132, "i1"), boost(2430, 226), scrap(2610, 218)
      ]
    },
    {
      name: "Scrap Cannon",
      objective: "Fire scrap away before it blocks the route.",
      length: 2860,
      spawn: { x: 80, y: 184 },
      tip: "Attract, release, and let scrap become a projectile.",
      items: [
        scrap(300, 130), scrap(340, 170), boost(500, 226),
        scrap(680, 226), spike(825, 270, 90), spring(980, 136),
        scrap(1150, 132), bomb(1300, 226), portal(1470, 226, "j1"),
        coin(1620, 118), portal(1800, 132, "j1"), key(1970, 226),
        gate(2160, 182), boost(2360, 226), coin(2580, 118)
      ]
    },
    {
      name: "Spring Furnace",
      objective: "Keep momentum through hot spots.",
      length: 2900,
      spawn: { x: 80, y: 222 },
      tip: "Springs save you from slow recoveries.",
      items: [
        spring(270, 224), bomb(430, 132), boost(590, 226),
        spring(760, 136), spike(920, 270, 112), portal(1100, 226, "k1"),
        scrap(1260, 132), portal(1440, 126, "k1"), spring(1610, 224),
        key(1790, 118), gate(1980, 182), bomb(2150, 226),
        boost(2320, 226), coin(2540, 118), spike(2700, 270, 90)
      ]
    },
    {
      name: "Portal Finale Prep",
      objective: "Read a dense portal course under chase pressure.",
      length: 2920,
      spawn: { x: 80, y: 196 },
      tip: "The storm starts close now. Portal exits must be clean.",
      chase: { startBehind: 120, speed: 130, catchup: 62, targetGap: 108, name: "Storm" },
      items: [
        boost(260, 226), portal(430, 126, "l1"), key(580, 226),
        portal(760, 226, "l1"), spike(900, 270, 96), gate(1080, 182),
        portal(1240, 226, "m1"), block(1390, 132), portal(1570, 126, "m1"),
        bomb(1740, 226), spring(1910, 136), boost(2090, 226),
        coin(2300, 118), scrap(2500, 222), spike(2700, 260, 115)
      ]
    },
    {
      name: "Rush Exam",
      objective: "Pass the full mechanics exam while chased.",
      length: 3000,
      spawn: { x: 80, y: 188 },
      tip: "No new rules. Just no time to hesitate.",
      chase: { startBehind: 124, speed: 131, catchup: 66, targetGap: 110, name: "Pursuer" },
      items: [
        coin(230, 118), boost(380, 226), bomb(540, 132),
        key(700, 226), portal(860, 126, "n1"), spike(1010, 270, 100),
        portal(1210, 226, "n1"), gate(1390, 182), block(1550, 132),
        spring(1720, 224), bomb(1900, 226), boost(2070, 136),
        portal(2240, 226, "o1"), coin(2390, 118), portal(2580, 132, "o1"),
        scrap(2780, 220)
      ]
    },
    {
      name: "Magnet Master",
      objective: "Defeat the final boss chase.",
      length: 3120,
      spawn: { x: 80, y: 194 },
      tip: "Final boss: stay smooth, take boosts, and never park.",
      chase: { startBehind: 128, speed: 132, catchup: 72, targetGap: 112, name: "Boss" },
      items: [
        boost(250, 226), coin(390, 118), portal(540, 226, "p1"),
        key(700, 126), portal(870, 126, "p1"), spike(1010, 270, 110),
        gate(1190, 182), bomb(1350, 226), spring(1520, 136),
        portal(1690, 226, "q1"), block(1840, 132), portal(2030, 126, "q1"),
        boost(2200, 226), bomb(2380, 132), scrap(2550, 224),
        spring(2730, 136), coin(2910, 118), coin(2950, 118)
      ]
    }
  ];

  function starTimes(three, two, one) {
    return { three, two, one };
  }

  function routeNotes(safe, greedy, expert) {
    return { safe, greedy, expert };
  }

  const LEVEL_CURVE_SOURCE_INDICES = [
    0, 1, 2, 3, 4,
    5, 6, 7, 8, 9,
    10, 11, 12, 13, 14,
    27, 45, 38, 34, 18,
    23, 40, 16, 46, 28,
    22, 25, 32, 44, 29,
    24, 17, 20, 33, 36,
    15, 21, 30, 31, 37, 41, 43,
    19, 26, 35, 39, 42, 47, 48, 49
  ];

  const LEVEL_TUNING = [
    {
      theme: "tutorial-move",
      magnetQuestion: "Can the player hold a clean lane without magnet input?",
      starTimes: starTimes(7.5, 11, 18),
      routeNotes: routeNotes(
        "Follow the full coin line at a relaxed pace.",
        "Cut the lane changes cleanly.",
        "Stay centered on every coin without braking."
      )
    },
    {
      theme: "tutorial-attract",
      magnetQuestion: "Can the player use a short hold to pull nearby coins?",
      starTimes: starTimes(8.2, 12.5, 20),
      routeNotes: routeNotes(
        "Hold attract whenever coins appear.",
        "Use shorter holds and keep the line smooth.",
        "Pull both coin groups without drifting off the center lane."
      )
    },
    {
      theme: "tutorial-pulse",
      magnetQuestion: "Can the player pulse scrap before contact?",
      starTimes: starTimes(9, 13.5, 21),
      routeNotes: routeNotes(
        "Pulse early and stay safe.",
        "Pulse closer to the scrap to keep more speed.",
        "Hit the scrap late enough for a strong pulse."
      )
    },
    {
      theme: "tutorial-key",
      magnetQuestion: "Can the player pull a key before the gate?",
      starTimes: starTimes(10.2, 15, 23),
      routeNotes: routeNotes(
        "Take the key and pass the gate safely.",
        "Pull the key while following the coin line.",
        "Collect the key without leaving the fastest lane."
      )
    },
    {
      theme: "tutorial-dodge",
      magnetQuestion: "Can the player identify non-magnetic spike danger?",
      starTimes: starTimes(9.8, 14.8, 23),
      routeNotes: routeNotes(
        "Steer around both spike pockets.",
        "Use smaller lane changes around the spikes.",
        "Thread the upper route with no wasted drift."
      )
    },
    {
      theme: "tutorial-spring",
      magnetQuestion: "Can the player pulse springs for forward momentum?",
      starTimes: starTimes(11, 16, 25),
      routeNotes: routeNotes(
        "Use the safe spring boosts.",
        "Pulse each spring while staying on the coin line.",
        "Chain spring boosts with minimal steering correction."
      )
    },
    {
      theme: "tutorial-bomb",
      magnetQuestion: "Can the player repulse bombs instead of attracting them?",
      starTimes: starTimes(11.4, 16.5, 26),
      routeNotes: routeNotes(
        "Pulse bombs early and survive.",
        "Keep movement smooth after each bomb pulse.",
        "Pulse late enough to keep speed through both bombs."
      )
    },
    {
      theme: "tutorial-portal",
      magnetQuestion: "Can the player read a portal exit lane?",
      starTimes: starTimes(12, 17.5, 27),
      routeNotes: routeNotes(
        "Enter the portal and settle safely after the exit.",
        "Recover into the exit coin line.",
        "Use the portal without losing horizontal speed."
      )
    },
    {
      theme: "tutorial-boost",
      magnetQuestion: "Can the player steer during boost recovery?",
      starTimes: starTimes(12.2, 18, 28),
      routeNotes: routeNotes(
        "Ride each boost and avoid the spike.",
        "Correct the lane while the boost is active.",
        "Carry boost speed through the full route."
      )
    },
    {
      theme: "tutorial-combo",
      magnetQuestion: "Can the player combine pull, pulse, key, and dodge?",
      starTimes: starTimes(13.5, 19.5, 30),
      routeNotes: routeNotes(
        "Use each learned action in order.",
        "Collect key and coins without stopping at the gate.",
        "Pulse scrap and ride the spring exit in one flow."
      )
    },
    { starTimes: starTimes(12.8, 18.5, 29) },
    { starTimes: starTimes(13.5, 19.5, 30) },
    { starTimes: starTimes(14.2, 20.5, 31.5) },
    { starTimes: starTimes(14, 20, 31) },
    { starTimes: starTimes(15.4, 22, 34) },
    {
      name: "Projectile 16: Scrap Sweep",
      objective: "Cluster scrap, then pulse through the opening.",
      theme: "scrap-projectile",
      magnetQuestion: "Should the player gather scrap first or pulse immediately?",
      starTimes: starTimes(17, 24.5, 37),
      routeNotes: routeNotes(
        "Stay wide and pulse the first scrap wall early.",
        "Pull the cluster briefly, then release to open the middle.",
        "Turn the cluster into a forward projectile without slowing."
      ),
      tip: "Scrap can clear space if you pulse it before it clogs the lane."
    },
    {
      name: "Projectile 17: Scrap Cannon",
      objective: "Fire scrap away before it blocks the route.",
      theme: "scrap-projectile",
      magnetQuestion: "When does pulled scrap become useful instead of dangerous?",
      starTimes: starTimes(20, 29, 43),
      routeNotes: routeNotes(
        "Pulse each scrap pocket before entering it.",
        "Use short attract taps to line scrap up for the throw.",
        "Throw scrap through the route while keeping boost speed."
      ),
      tip: "Attract only long enough to aim the scrap, then pulse it away."
    },
    {
      name: "Projectile 18: Magnet Draft",
      objective: "Use scrap movement as cover and risk.",
      theme: "scrap-projectile",
      magnetQuestion: "Is the moving scrap a shield, a shortcut, or the hazard?",
      starTimes: starTimes(18.8, 27, 41),
      routeNotes: routeNotes(
        "Leave the risky scrap alone and take the safe lane.",
        "Pull scrap just enough to open the coin route.",
        "Use one clean pulse to carry momentum through the draft."
      ),
      tip: "Scrap is useful only while you still control its distance."
    },
    {
      name: "Projectile 19: Needle Thread",
      objective: "Thread narrow gaps without overpulling scrap.",
      theme: "scrap-projectile",
      magnetQuestion: "Can the player pulse scrap without dragging it into the gap?",
      starTimes: starTimes(18, 26, 39),
      routeNotes: routeNotes(
        "Skip greedy pulls and steer the safe openings.",
        "Pulse scrap away before the narrow sections.",
        "Use a late pulse to keep the fast line clear."
      ),
      tip: "Tiny pulls. Let the runner keep moving, then pulse only near danger."
    },
    {
      name: "Projectile 20: Scrap Maze",
      objective: "Pick the clean scrap route through mixed objects.",
      theme: "scrap-projectile",
      magnetQuestion: "Which scrap should be pulsed, and which should be ignored?",
      starTimes: starTimes(16.5, 24, 36),
      routeNotes: routeNotes(
        "Take the safest lane and pulse only the blocking scrap.",
        "Collect the key while avoiding the bomb-side pull.",
        "Use one decisive pulse to keep the fastest gate route open."
      ),
      tip: "Do not attract everything. Choose the one scrap piece that matters."
    },
    {
      name: "Risk 21: Bomb Slalom",
      objective: "Pulse bombs while staying on the coin line.",
      theme: "bomb-risk",
      magnetQuestion: "How short can the pull be before bombs drift in?",
      starTimes: starTimes(16.8, 24.5, 37),
      routeNotes: routeNotes(
        "Pulse bombs early and ignore unsafe coins.",
        "Tap attract between bombs, then release quickly.",
        "Carry the coin line with late bomb pulses and no panic steer."
      ),
      tip: "Long holds near bombs are dangerous. Tap, then pulse."
    },
    {
      name: "Risk 22: Bomb Greed",
      objective: "Choose safe finish or greedy bomb-side coins.",
      theme: "bomb-risk",
      magnetQuestion: "Are the extra coins worth the bomb-side route?",
      starTimes: starTimes(19.2, 28, 42),
      routeNotes: routeNotes(
        "Take the open lane and leave the risky coins.",
        "Grab the bomb-side coins with short pulls only.",
        "Use a tight pulse to clear the bomb and keep boost speed."
      ),
      tip: "The greedy route is optional. Surviving is still a win."
    },
    {
      name: "Risk 23: Treasure Gate",
      objective: "Take the key, then judge the bomb-side treasure.",
      theme: "bomb-risk",
      magnetQuestion: "Should the player stay safe after the key or risk the coin line?",
      starTimes: starTimes(16, 23, 35),
      routeNotes: routeNotes(
        "Take the key and pass the first gate cleanly.",
        "Use the boost route, then pulse the bomb before collecting.",
        "Chain key, boost, bomb pulse, and second gate without slowing."
      ),
      tip: "The exit matters more than the treasure. Pull only when the bomb is readable."
    },
    {
      name: "Risk 24: Spring Furnace",
      objective: "Use springs to recover from bomb pressure.",
      theme: "bomb-risk",
      magnetQuestion: "Can a spring rescue speed after a bomb pulse?",
      starTimes: starTimes(21, 30, 45),
      routeNotes: routeNotes(
        "Pulse bombs early and use springs to recover.",
        "Take spring boosts while keeping the bomb lane clear.",
        "Late-pulse bombs and hit every spring rhythm."
      ),
      tip: "Springs save slow recoveries, but bombs still punish long pulls."
    },
    {
      name: "Risk 25: Portal Sandwich",
      objective: "Teleport between two bomb pockets safely.",
      theme: "bomb-risk",
      magnetQuestion: "Is the portal exit safe before the bomb starts moving?",
      starTimes: starTimes(17.5, 25.5, 38),
      routeNotes: routeNotes(
        "Use portals to skip the tightest bomb pocket.",
        "Pulse the bomb-side pocket after each portal exit.",
        "Read both exits early and keep the fast portal line."
      ),
      tip: "Portals are safe only if the exit lane is clear before you pull."
    },
    {
      name: "Route 26: Fast Key",
      objective: "Boost through the lock after grabbing the key.",
      theme: "key-portal-route",
      magnetQuestion: "Can the player pull the key without missing the fast gate line?",
      starTimes: starTimes(16.5, 24, 36),
      routeNotes: routeNotes(
        "Take the key first, then settle for the gate.",
        "Boost into the gate while correcting the lane.",
        "Pull the key from the fast route and never brake before the lock."
      ),
      tip: "A boost after the key turns the gate into a timing check."
    },
    {
      name: "Route 27: Two Lane Gate",
      objective: "Choose the safer lane after the gate.",
      theme: "key-portal-route",
      magnetQuestion: "Does the player take the upper shortcut or the safer lower route?",
      starTimes: starTimes(17.2, 25, 38),
      routeNotes: routeNotes(
        "Open the gate and stay on the lower lane.",
        "Use the upper route after the gate for better time.",
        "Pulse scrap before the portal and land directly into the shortcut."
      ),
      tip: "The upper lane is faster; the lower lane is safer."
    },
    {
      name: "Route 28: Portal Chain",
      objective: "Read two portal pairs in a row.",
      theme: "key-portal-route",
      magnetQuestion: "Can the player remember the next exit while handling metal?",
      starTimes: starTimes(18.5, 27, 40),
      routeNotes: routeNotes(
        "Take each portal exit slowly and find the key.",
        "Use the second portal pair to shorten the gate route.",
        "Read both pairs early and pulse the scrap without losing speed."
      ),
      tip: "Each portal pair has its own exit lane. Look ahead before pulling."
    },
    {
      name: "Route 29: Key Detour",
      objective: "Take a detour for the key, then return fast.",
      theme: "key-portal-route",
      magnetQuestion: "Can a key detour become a shortcut with portals?",
      starTimes: starTimes(20.5, 30, 45),
      routeNotes: routeNotes(
        "Take the detour, collect the key, and return safely.",
        "Use the portal pair to shorten the key route.",
        "Exit the detour on boost speed and pulse the final scrap late."
      ),
      tip: "Portals can turn a detour into a shortcut if the exit is prepared."
    },
    {
      name: "Route 30: First Chase",
      objective: "Escape the storm while clearing the key route.",
      theme: "key-portal-chase",
      magnetQuestion: "Can the player keep momentum while still taking the key?",
      starTimes: starTimes(17.8, 26, 39),
      routeNotes: routeNotes(
        "Prioritize survival and clear the gate.",
        "Use boosts to rebuild space from the storm.",
        "Take the key and portal route without giving up chase distance."
      ),
      tip: "This is the first chase. Boosts buy space, but the key still matters."
    },
    {
      name: "Rhythm 31: Spring Portal",
      objective: "Bounce into a portal route.",
      theme: "spring-boost-rhythm",
      magnetQuestion: "When should the spring pulse line up the portal exit?",
      starTimes: starTimes(16.5, 24, 36),
      routeNotes: routeNotes(
        "Pulse the spring early and take the portal safely.",
        "Use spring timing to meet the portal lane.",
        "Perfect-pulse the spring and exit into the fast route."
      ),
      tip: "Spring kicks can line you up for portals."
    },
    {
      name: "Rhythm 32: Pinball Run",
      objective: "Let boosts and springs carry the run.",
      theme: "spring-boost-rhythm",
      magnetQuestion: "Can the player do less and let boosts carry the route?",
      starTimes: starTimes(15.5, 22.5, 34),
      routeNotes: routeNotes(
        "Use each boost and spring with safe recovery.",
        "Pulse springs on rhythm and avoid oversteering.",
        "Chain boost, spring, portal, and pulse with no dead time."
      ),
      tip: "This one is about rhythm: boost, pulse, spring."
    },
    {
      name: "Rhythm 33: Boost Weave",
      objective: "Use boosts without drifting into spikes.",
      theme: "spring-boost-rhythm",
      magnetQuestion: "Can the player steer during boost speed without panic?",
      starTimes: starTimes(15.8, 23, 35),
      routeNotes: routeNotes(
        "Ride boosts and use wide recovery lanes.",
        "Pulse hazards only after the boost line settles.",
        "Carry boost speed through each weave and spring."
      ),
      tip: "Boost pads are fast, but you still steer during the burst."
    },
    {
      name: "Rhythm 34: Boost Brake",
      objective: "Boost hard, then recover before hazards.",
      theme: "spring-boost-rhythm",
      magnetQuestion: "When should the player stabilize after a boost?",
      starTimes: starTimes(18, 26, 39),
      routeNotes: routeNotes(
        "Use the safe recovery lane after each boost.",
        "Pulse after boost to stabilize near hazards.",
        "Take the fast boost line and correct before every pocket."
      ),
      tip: "A pulse after a boost can stabilize the lane."
    },
    {
      name: "Rhythm 35: Bounce Vault",
      objective: "Vault over trouble with spring timing.",
      theme: "spring-boost-rhythm",
      magnetQuestion: "Can spring timing replace a slow dodge?",
      starTimes: starTimes(18.5, 27, 40),
      routeNotes: routeNotes(
        "Use springs as safe recovery points.",
        "Pulse springs close enough to cross hazard pockets.",
        "Vault every danger pocket while holding the fast route."
      ),
      tip: "Springs are strongest when you release near them."
    },
    {
      name: "Pressure 36: Switchback Pop",
      objective: "Portal high, then recover low.",
      theme: "mixed-pressure",
      magnetQuestion: "Can the player recover after a portal before pulsing scrap?",
      starTimes: starTimes(15.8, 23, 35),
      routeNotes: routeNotes(
        "Take the visible portal route and recover safely.",
        "Pulse the scrap after landing low.",
        "Use the portal switchback to set up the boost finish."
      ),
      tip: "Portals change your lane. Drag gently after landing."
    },
    {
      name: "Pressure 37: Portal Drift",
      objective: "Land clean after a portal jump.",
      theme: "mixed-pressure",
      magnetQuestion: "Can the player settle the exit lane before attracting metal?",
      starTimes: starTimes(16.2, 23.8, 36),
      routeNotes: routeNotes(
        "Take the portal and skip the spike pocket.",
        "Settle after the portal, then pulse the scrap.",
        "Land directly into the bomb-safe line with no extra drift."
      ),
      tip: "After a portal, drag lightly to settle into the new lane."
    },
    {
      name: "Pressure 38: High Road",
      objective: "Stay high through portals and springs.",
      theme: "mixed-pressure",
      magnetQuestion: "Is the high shortcut worth the tighter landing?",
      starTimes: starTimes(17.8, 26, 39),
      routeNotes: routeNotes(
        "Stay safe and use the lower recovery route.",
        "Take the high route, then pulse the scrap low.",
        "Hold the high shortcut through spring and portal rhythm."
      ),
      tip: "The high route is quicker, but landing is tighter."
    },
    {
      name: "Pressure 39: Low Road",
      objective: "Thread the lower lane with short pulses.",
      theme: "mixed-pressure",
      magnetQuestion: "Can the player stay low without panic-pulling hazards?",
      starTimes: starTimes(18, 26.5, 40),
      routeNotes: routeNotes(
        "Use the low key route and avoid risky pulls.",
        "Short-pulse hazards while staying near the floor.",
        "Use portals and boosts to keep the low shortcut alive."
      ),
      tip: "Stay calm near the floor. Spikes punish panic drags."
    },
    {
      name: "Pressure 40: Purple Shortcut",
      objective: "Use portals to skip a slow route.",
      theme: "mixed-pressure",
      magnetQuestion: "Can the player commit to the portal shortcut before the slow lane?",
      starTimes: starTimes(19.2, 28, 42),
      routeNotes: routeNotes(
        "Ignore the shortcut and clear the slow route.",
        "Take the first shortcut and recover before the key.",
        "Use both shortcuts and pulse the bomb without losing speed."
      ),
      tip: "The shortcut is optional, but it saves time."
    },
    {
      name: "Pressure 41: Portal Pinball",
      objective: "Bounce between pads and portals.",
      theme: "mixed-pressure",
      magnetQuestion: "Can the player let springs and portals do the work?",
      starTimes: starTimes(19.8, 29, 43),
      routeNotes: routeNotes(
        "Take each spring or portal with safe recovery.",
        "Use the fast portal pair and pulse the bomb after exit.",
        "Chain every bounce and portal without manual overcorrection."
      ),
      tip: "Do less. Let the toys throw you forward."
    },
    {
      name: "Pressure 42: Boost Maze",
      objective: "Take boosts through staggered hazards.",
      theme: "mixed-pressure",
      magnetQuestion: "Which recovery lane belongs to each boost?",
      starTimes: starTimes(20.5, 30, 44),
      routeNotes: routeNotes(
        "Use each boost and recover in the obvious lane.",
        "Take the portal boost route after the bomb pocket.",
        "Hold boost speed through key, gate, spring, and final sprint."
      ),
      tip: "Every boost has a recovery lane after it."
    },
    {
      name: "Final 43: Combo Course",
      objective: "Clear a full combo course.",
      theme: "final-exam",
      magnetQuestion: "Can the player solve boost, portal, pulse, and key in one route?",
      starTimes: starTimes(17.2, 25, 38),
      routeNotes: routeNotes(
        "Use each known action in a safe order.",
        "Take the portal route and clear the gate with momentum.",
        "Chain every mechanic without slowing before the finish."
      ),
      tip: "No new rules now. Read the next known action before it arrives."
    },
    {
      name: "Final 44: Coin Storm",
      objective: "Collect a wide arc without losing control.",
      theme: "final-exam",
      magnetQuestion: "Can the player ignore coins that would break the route?",
      starTimes: starTimes(16.8, 24.5, 37),
      routeNotes: routeNotes(
        "Follow the smoothest line and skip greedy coins.",
        "Use attract only when the coin arc matches your lane.",
        "Take the wide arc without losing boost or portal timing."
      ),
      tip: "You do not need every coin. Follow the smoothest line."
    },
    {
      name: "Final 45: Lockstep",
      objective: "Carry the key through two fast choices.",
      theme: "final-exam",
      magnetQuestion: "Can the player plan the key, gate, portal, and second gate together?",
      starTimes: starTimes(18.8, 27.5, 41),
      routeNotes: routeNotes(
        "Take the key safely and slow for each gate.",
        "Use boost and portal timing to stay ahead of the gates.",
        "Carry the key route as one continuous line."
      ),
      tip: "Do not rush the key pickup; the gate comes quickly."
    },
    {
      name: "Final 46: Combo Sprint",
      objective: "Outrun the pursuer through a fast lane.",
      theme: "final-chase",
      magnetQuestion: "Can the player keep chase distance while solving a mixed route?",
      starTimes: starTimes(19, 28, 42),
      routeNotes: routeNotes(
        "Use every boost to rebuild distance.",
        "Take the key and gate while the pursuer is visible.",
        "Hold the fastest route without letting the chase force mistakes."
      ),
      tip: "The pursuer is visible from the left edge. Boosts buy space."
    },
    {
      name: "Final 47: Bomb Gate",
      objective: "Unlock the gate while the boss closes in.",
      theme: "final-chase",
      magnetQuestion: "Can the player pulse bombs without stopping for the boss?",
      starTimes: starTimes(19.4, 28.5, 43),
      routeNotes: routeNotes(
        "Pulse bombs early and clear the key route.",
        "Use portals and springs to keep boss distance.",
        "Late-pulse bombs while holding the fastest gate line."
      ),
      tip: "Boss chase plus bombs: tap-pulse, do not stall."
    },
    {
      name: "Final 48: Portal Finale Prep",
      objective: "Read a dense portal course under chase pressure.",
      theme: "final-chase",
      magnetQuestion: "Can the player read portal exits before the storm compresses space?",
      starTimes: starTimes(20.5, 30, 45),
      routeNotes: routeNotes(
        "Take portals safely and rebuild space with boosts.",
        "Use the gate route without stopping at portal exits.",
        "Read each exit early enough to keep storm distance."
      ),
      tip: "The storm starts close now. Portal exits must be clean."
    },
    {
      name: "Final 49: Rush Exam",
      objective: "Pass the full mechanics exam while chased.",
      theme: "final-chase",
      magnetQuestion: "Can the player execute learned actions with no hesitation?",
      starTimes: starTimes(21, 31, 46),
      routeNotes: routeNotes(
        "Use known mechanics in order and survive the chase.",
        "Keep speed through the key, portal, gate, and spring sequence.",
        "Treat the whole level as one planned route."
      ),
      tip: "No new rules. Just no time to hesitate."
    },
    {
      name: "Final 50: Magnet Master",
      objective: "Defeat the final boss chase.",
      theme: "final-boss",
      magnetQuestion: "Can the player combine every learned route choice under boss pressure?",
      starTimes: starTimes(22, 32.5, 48),
      routeNotes: routeNotes(
        "Survive the boss with safe portals and early bomb pulses.",
        "Use boosts, springs, and gates to rebuild distance.",
        "Run the boss route cleanly without a wasted pull or panic pulse."
      ),
      tip: "Final boss: stay smooth, take boosts, and never park."
    }
  ];

  function applyLevelCurve() {
    const originalLevels = LEVELS.slice();
    LEVELS.splice(0, LEVELS.length, ...LEVEL_CURVE_SOURCE_INDICES.map(index => originalLevels[index]));
    LEVELS.forEach((level, index) => {
      Object.assign(level, LEVEL_TUNING[index]);
      applyLateGameDifficulty(level, index);
    });
  }

  function scaleStarTimes(times, factor) {
    if (!times) return times;
    return {
      three: Number((times.three * factor).toFixed(1)),
      two: Number((times.two * factor).toFixed(1)),
      one: Number((times.one * factor).toFixed(1))
    };
  }

  function applyLateGameDifficulty(level, index) {
    if (index < LATE_DIFFICULTY_START_INDEX) return;
    const depth = index - LATE_DIFFICULTY_START_INDEX;
    const starFactor = index >= 42 ? 0.88 : index >= 36 ? 0.9 : 0.93;
    level.starTimes = scaleStarTimes(level.starTimes, starFactor);
    level.hazardPressure = 1.08 + Math.min(0.18, depth * 0.01);
    level.lateDifficulty = true;
    addLateRoutePressure(level, index);

    if (!level.chase) return;
    const chaseFactor = 1.025 + Math.min(0.035, depth * 0.003);
    level.chase = {
      ...level.chase,
      speed: Number((level.chase.speed * chaseFactor).toFixed(1)),
      catchup: Number((level.chase.catchup * (1.04 + Math.min(0.04, depth * 0.002))).toFixed(1)),
      targetGap: Math.max(102, (level.chase.targetGap ?? 108) - 2)
    };
  }

  function routePressureClear(level, candidate, minDx = 96, minDy = 54) {
    return !level.items.some(item => (
      Math.abs((item.x ?? 0) - candidate.x) < minDx &&
      Math.abs(((item.visualY ?? item.y) ?? 0) - candidate.y) < minDy
    ));
  }

  function addRoutePressureItem(level, item, minDx, minDy) {
    if (!routePressureClear(level, item, minDx, minDy)) return false;
    level.items.push(item);
    return true;
  }

  function addLateRoutePressure(level, index) {
    if (index > 44) return;
    const length = level.length;
    const upper = 132 + (index % 3) * 10;
    const lower = 224 - (index % 2) * 8;
    const mid = 182;

    addRoutePressureItem(level, scrap(Math.round(length * 0.56), index % 2 ? upper : lower), 110, 58);
    if (index >= 35) addRoutePressureItem(level, bomb(Math.round(length * 0.7), index % 2 ? lower : upper), 120, 62);
    if (index >= 39) addRoutePressureItem(level, spike(Math.round(length * 0.82), index % 2 ? TRACK_TOP + 6 : TRACK_BOTTOM - 44, 72), 140, 58);
    if (index >= 42) addRoutePressureItem(level, block(Math.round(length * 0.47), mid), 120, 72);
  }

  applyLevelCurve();

  const DEFAULT_EFFECT_ID = "classic";
  const LEGACY_EFFECT_ID_MAP = {
    classic: "classic",
    copper: "frost",
    neon: "neon",
    spring: "gold",
    storm: "neon",
    scrap: "frost",
    danger: "neon",
    deluxe: "gold"
  };
  const EFFECT_THEMES = [
    {
      id: "classic",
      name: "Classic Field",
      unlockStars: 0,
      price: 0,
      field: "#2ee7a8",
      pulse: "#45d7ff",
      good: "#7ee8ff",
      perfect: "#ffd34d",
      danger: "#ff5c7a",
      spring: "#ffeaa0",
      particle: "effectClassic",
      description: "Magnetic spark"
    },
    {
      id: "frost",
      name: "Frost Ring",
      unlockStars: 12,
      price: 40,
      field: "#9de6ff",
      pulse: "#dff8ff",
      good: "#9de6ff",
      perfect: "#fff5c7",
      danger: "#ff8fa3",
      spring: "#e8fbff",
      particle: "effectFrost",
      description: "Ice crystal"
    },
    {
      id: "neon",
      name: "Neon Sparks",
      unlockStars: 28,
      price: 90,
      field: "#b66cff",
      pulse: "#7ee8ff",
      good: "#7ee8ff",
      perfect: "#ffd34d",
      danger: "#ff8fa3",
      spring: "#f6e7ff",
      particle: "effectNeon",
      description: "Electric bolt"
    },
    {
      id: "gold",
      name: "Gold Burst",
      unlockStars: 45,
      price: 160,
      field: "#ffd34d",
      pulse: "#fff5c7",
      good: "#ffeaa0",
      perfect: "#fff5c7",
      danger: "#ff8fa3",
      spring: "#fff5c7",
      particle: "effectGold",
      description: "Star flare"
    },
    {
      id: REWARDED_EFFECT_ID,
      name: "Volt Trail",
      unlockStars: 0,
      price: 0,
      rewarded: true,
      field: "#7ee8ff",
      pulse: "#b66cff",
      good: "#7ee8ff",
      perfect: "#ffd34d",
      danger: "#ff5c7a",
      spring: "#fff5c7",
      particle: "effectNeon",
      description: "Reward ad unlock"
    }
  ];

  const state = {
    mode: "title",
    levelIndex: 0,
    totalCoins: 0,
    sound: true,
    music: true,
    currentEffectId: DEFAULT_EFFECT_ID,
    ownedEffectIds: [DEFAULT_EFFECT_ID],
    bestLevel: 0,
    unlockedLevel: 1,
    bestStars: Array(LEVELS.length).fill(0),
    bestTimes: Array(LEVELS.length).fill(null),
    audioUnlocked: false,
    audioSuppressed: false,
    adActive: false,
    startedOnce: false,
    pausedElapsedMs: 0,
    levelsSinceCommercial: 0,
    lastCommercialAt: -Infinity,
    levelStartTime: 0,
    levelSelectReturn: "title",
    settingsReturn: "title",
    effectReturn: "title",
    lastResult: null,
    lastFailReason: "",
    lastTime: 0,
    shake: 0,
    cameraX: 0,
    chaseX: null,
    pixelRatio: 1,
    flash: 0,
    pulse: null,
    toastTimer: 0,
    toastText: "",
    input: {
      active: false,
      pointerId: null,
      attractSource: null,
      steerActive: false,
      steerPointerId: null,
      targetY: HEIGHT / 2,
      pressTrackY: HEIGHT / 2,
      pressPlayerY: HEIGHT / 2,
      steerPressTrackY: HEIGHT / 2,
      steerPressPlayerY: HEIGHT / 2,
      keyboardY: 0,
      attractKey: false,
      pulseCooldown: 0
    },
    player: null,
    level: null,
    items: [],
    particles: [],
    floatTexts: []
  };

  function coin(x, y) {
    return { type: "coin", x, y, r: 10, collectR: COIN_COLLECT_RADIUS, metal: true };
  }

  function scrap(x, y) {
    return { type: "scrap", x, y, w: 32, h: 28, r: 20, metal: true, mass: 1.05 };
  }

  function block(x, y) {
    return { type: "block", x, y, w: 36, h: 48, metal: true, fixed: true, mass: 4 };
  }

  function bomb(x, y) {
    return { type: "bomb", x, y, r: 15, metal: true, mass: 1.05, spin: 0 };
  }

  function key(x, y) {
    return { type: "key", x, y, r: 13, collectR: KEY_COLLECT_RADIUS, metal: true, mass: 0.72 };
  }

  function spike(x, y, w) {
    return { type: "spike", x, y, w, h: 32, metal: false };
  }

  function spring(x, y) {
    return { type: "spring", x, y, r: 18, metal: true, fixed: true, cooldown: 0 };
  }

  function gate(x, y) {
    return { type: "gate", x, y: TRACK_TOP, visualY: y, w: 34, h: TRACK_BOTTOM - TRACK_TOP, metal: true, fixed: true, locked: true };
  }

  function boost(x, y) {
    return { type: "boost", x, y, w: 58, h: 24, metal: false, fixed: true, cooldown: 0 };
  }

  function portal(x, y, pair) {
    return { type: "portal", x, y, r: 20, metal: false, fixed: true, pair, cooldown: 0 };
  }

  function cloneItem(item) {
    return {
      ...item,
      baseX: item.x,
      baseY: item.y,
      vx: 0,
      vy: 0,
      collected: false,
      open: false,
      finishBonusEligible: false,
      finishBonusAwarded: false
    };
  }

  function resetProgressState() {
    state.totalCoins = 0;
    state.bestLevel = 0;
    state.unlockedLevel = 1;
    state.bestStars = Array(LEVELS.length).fill(0);
    state.bestTimes = Array(LEVELS.length).fill(null);
    state.currentEffectId = DEFAULT_EFFECT_ID;
    state.ownedEffectIds = [DEFAULT_EFFECT_ID];
  }

  function normalizeLevelNumber(value, fallback = 0) {
    return clamp(Math.floor(Number.isFinite(value) ? value : fallback), 0, LEVELS.length);
  }

  function normalizeSaveArray(value, mapValue) {
    const next = Array(LEVELS.length).fill(null);
    if (!Array.isArray(value)) return next;
    for (let i = 0; i < Math.min(value.length, LEVELS.length); i += 1) {
      next[i] = mapValue(value[i]);
    }
    return next;
  }

  function normalizeStarsArray(value, migratedBestLevel) {
    const stars = normalizeSaveArray(value, item => clamp(Math.floor(Number(item) || 0), 0, 3)).map(item => item ?? 0);
    for (let i = 0; i < migratedBestLevel; i += 1) {
      if (stars[i] <= 0) stars[i] = 1;
    }
    return stars;
  }

  function normalizeTimesArray(value) {
    return normalizeSaveArray(value, item => {
      const seconds = Number(item);
      return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
    });
  }

  function effectIdFromLegacy(id) {
    return LEGACY_EFFECT_ID_MAP[id] ?? id;
  }

  function effectById(id) {
    const effectId = effectIdFromLegacy(id);
    return EFFECT_THEMES.find(effect => effect.id === effectId) ?? EFFECT_THEMES[0];
  }

  function normalizeOwnedEffectIds(value) {
    const known = new Set(EFFECT_THEMES.map(effect => effect.id));
    const owned = new Set([DEFAULT_EFFECT_ID]);
    if (Array.isArray(value)) {
      for (const id of value) {
        const effectId = effectIdFromLegacy(id);
        if (known.has(effectId)) owned.add(effectId);
      }
    }
    return Array.from(owned);
  }

  function normalizeCurrentEffectId(value, ownedEffectIds) {
    const effectId = effectIdFromLegacy(value);
    return ownedEffectIds.includes(effectId) ? effectId : DEFAULT_EFFECT_ID;
  }

  function syncProgressFromRecords() {
    let highestCleared = state.bestLevel;
    for (let i = 0; i < state.bestStars.length; i += 1) {
      if (state.bestStars[i] > 0) highestCleared = Math.max(highestCleared, i + 1);
    }
    state.bestLevel = normalizeLevelNumber(highestCleared);
    state.unlockedLevel = clamp(
      normalizeLevelNumber(state.unlockedLevel, 1),
      1,
      LEVELS.length
    );
    state.unlockedLevel = Math.max(state.unlockedLevel, Math.min(state.bestLevel + 1, LEVELS.length));
  }

  function loadSave() {
    try {
      const raw = window.localStorage?.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      state.totalCoins = Number.isFinite(data.totalCoins) ? data.totalCoins : 0;
      state.bestLevel = normalizeLevelNumber(data.bestLevel);
      state.unlockedLevel = normalizeLevelNumber(data.unlockedLevel, Math.min(state.bestLevel + 1, LEVELS.length));
      if (state.unlockedLevel < 1) state.unlockedLevel = 1;
      state.bestStars = normalizeStarsArray(data.bestStars, state.bestLevel);
      state.bestTimes = normalizeTimesArray(data.bestTimes);
      syncProgressFromRecords();
      state.sound = data.sound !== false;
      state.music = Object.prototype.hasOwnProperty.call(data, "music") ? data.music !== false : state.sound;
      state.ownedEffectIds = normalizeOwnedEffectIds(data.ownedEffectIds ?? data.ownedSkinIds ?? data.unlockedSkins);
      state.currentEffectId = normalizeCurrentEffectId(data.currentEffectId ?? data.currentSkinId ?? data.selectedSkin, state.ownedEffectIds);
    } catch {
      resetProgressState();
    }
  }

  function saveGame() {
    try {
      window.localStorage?.setItem(STORAGE_KEY, JSON.stringify({
        totalCoins: state.totalCoins,
        bestLevel: state.bestLevel,
        unlockedLevel: state.unlockedLevel,
        bestStars: state.bestStars.map(stars => clamp(Math.floor(Number(stars) || 0), 0, 3)),
        bestTimes: state.bestTimes.map(seconds => Number.isFinite(seconds) ? seconds : null),
        sound: state.sound,
        music: state.music,
        currentEffectId: state.currentEffectId,
        ownedEffectIds: state.ownedEffectIds.filter(id => EFFECT_THEMES.some(effect => effect.id === id)),
        currentSkinId: state.currentEffectId,
        ownedSkinIds: state.ownedEffectIds.filter(id => EFFECT_THEMES.some(effect => effect.id === id))
      }));
    } catch {
      // Incognito/private modes can reject storage; gameplay should continue.
    }
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = src;
    });
  }

  async function loadJson(src) {
    const response = await fetch(src);
    if (!response.ok) throw new Error(`Asset JSON failed: ${src}`);
    return response.json();
  }

  function createAudio(src, { loop = false, volume = 0.8 } = {}) {
    const audio = new Audio(src);
    audio.preload = "auto";
    audio.loop = loop;
    audio.volume = volume;
    return audio;
  }

  function isLoopingAudio(key) {
    return key === "attractLoop" || key === "chaseWarningLoop" || key === "music";
  }

  function audioVolumeFor(key) {
    const volumes = {
      attractLoop: 0.18,
      chaseWarningLoop: 0.2,
      music: 0.22,
      bossIntro: 0.72,
      skinUnlock: 0.68,
      starCount: 0.62
    };
    return volumes[key] ?? 0.78;
  }

  async function loadAssets() {
    const imageEntries = Object.entries(ASSET_MANIFEST.images);
    const atlasEntries = Object.entries(ASSET_MANIFEST.atlases);

    await Promise.allSettled([
      ...imageEntries.map(async ([key, src]) => {
        resources.images[key] = await loadImage(src);
      }),
      ...atlasEntries.map(async ([key, src]) => {
        resources.atlases[key] = await loadJson(src);
      })
    ]);

    for (const [key, src] of Object.entries(ASSET_MANIFEST.audio)) {
      resources.audio[key] = createAudio(src, {
        loop: isLoopingAudio(key),
        volume: audioVolumeFor(key)
      });
    }

    resources.ready = true;
  }

  function setupAudio() {
    let audioCtx = null;
    let coinVariant = false;
    const activeLoops = new Set();
    const soundMap = {
      coin: () => (coinVariant = !coinVariant) ? "coin1" : "coin2",
      pulse: "pulse",
      fail: "bombFail",
      bomb: "bombFail",
      spike: "spikeFail",
      scrap: "scrapHit",
      scrapThrow: "scrapThrow",
      gateLocked: "gateLocked",
      gateOpen: "gateOpen",
      win: "levelClear",
      key: "key",
      spring: "spring",
      boost: "boost",
      portal: "portalEnter",
      portalExit: "portalExit",
      start: "levelStart",
      retry: "retry",
      bossIntro: "bossIntro",
      starCount: "starCount",
      skinUnlock: "skinUnlock",
      ui: "uiClick",
      back: "uiBack"
    };

    function fallbackBeep(type) {
      try {
        audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const table = {
          coin: [740, 0.045, 0.045],
          pulse: [130, 0.08, 0.075],
          fail: [90, 0.18, 0.09],
          bomb: [80, 0.2, 0.1],
          spike: [180, 0.12, 0.08],
          win: [520, 0.18, 0.075],
          key: [880, 0.09, 0.055],
          spring: [360, 0.12, 0.07],
          boost: [440, 0.1, 0.065],
          portal: [680, 0.14, 0.06],
          ui: [620, 0.035, 0.035],
          start: [460, 0.09, 0.055],
          retry: [250, 0.06, 0.045],
          bossIntro: [130, 0.22, 0.08],
          starCount: [920, 0.07, 0.04],
          skinUnlock: [700, 0.14, 0.06]
        };
        const [freq, duration, volume] = table[type] ?? table.coin;
        osc.type = type === "pulse" ? "sawtooth" : "triangle";
        osc.frequency.setValueAtTime(freq, now);
        if (type === "win") osc.frequency.exponentialRampToValueAtTime(freq * 1.5, now + duration);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(volume, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + duration + 0.02);
      } catch {
        // Audio can be blocked before a user gesture; keep gameplay running.
      }
    }

    function soundKey(type) {
      const entry = soundMap[type] ?? type;
      return typeof entry === "function" ? entry() : entry;
    }

    function loopEnabled(key) {
      if (state.audioSuppressed || state.adActive) return false;
      return key === "music" ? state.music : state.sound;
    }

    function play(type) {
      if (state.audioSuppressed || state.adActive) return;
      if (!state.sound) return;
      const key = soundKey(type);
      const source = resources.audio[key];
      if (!source) {
        fallbackBeep(type);
        return;
      }
      try {
        const audio = source.cloneNode();
        audio.volume = source.volume;
        audio.play().catch(() => fallbackBeep(type));
      } catch {
        fallbackBeep(type);
      }
    }

    function startLoop(key) {
      if (!loopEnabled(key) || activeLoops.has(key)) return;
      const source = resources.audio[key];
      if (!source) return;
      activeLoops.add(key);
      try {
        source.currentTime = 0;
        source.play().catch(() => activeLoops.delete(key));
      } catch {
        activeLoops.delete(key);
      }
    }

    function stopLoop(key) {
      const source = resources.audio[key];
      activeLoops.delete(key);
      if (!source) return;
      try {
        source.pause();
        source.currentTime = 0;
      } catch {
        // Ignore browser audio state quirks.
      }
    }

    function syncSettings() {
      if (state.audioSuppressed || state.adActive) {
        stopAllLoops();
        return;
      }
      if (!state.sound) {
        stopLoop("attractLoop");
        stopLoop("chaseWarningLoop");
      } else if (state.mode === "playing" && state.level?.chase) {
        startLoop("chaseWarningLoop");
      }
      if (!state.music || !state.audioUnlocked) stopLoop("music");
      else startLoop("music");
    }

    function stopAllLoops() {
      for (const key of Array.from(activeLoops)) stopLoop(key);
      stopLoop("music");
      stopLoop("attractLoop");
      stopLoop("chaseWarningLoop");
    }

    return { play, startLoop, stopLoop, stopAllLoops, syncSettings };
  }

  const audio = setupAudio();
  const playSound = type => audio.play(type);

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const cssWidth = Math.max(1, rect.width || window.innerWidth || 640);
    const cssHeight = Math.max(1, rect.height || window.innerHeight || 360);
    const aspect = cssWidth / cssHeight;
    const nextWidth = Math.round(clamp(HEIGHT * aspect, 160, 960));
    const nextRatio = Math.min(window.devicePixelRatio || 1, 2);

    WIDTH = nextWidth;
    PLAYER_X_ON_SCREEN = clamp(WIDTH * 0.24, 64, 135);
    state.pixelRatio = nextRatio;
    canvas.width = Math.round(WIDTH * nextRatio);
    canvas.height = Math.round(HEIGHT * nextRatio);

    if (state.player && state.level) {
      state.cameraX = clamp(state.player.x - PLAYER_X_ON_SCREEN, 0, Math.max(0, state.level.length - WIDTH));
    }
  }

  function usesTouchControls() {
    if (FORCE_TOUCH_CONTROLS) return true;
    const coarsePointer = window.matchMedia?.("(pointer: coarse)")?.matches;
    const noHover = window.matchMedia?.("(hover: none)")?.matches;
    return Boolean(coarsePointer || (noHover && navigator.maxTouchPoints > 0));
  }

  function controlsIntroText() {
    return usesTouchControls()
      ? "Swipe up and down on the left side. Hold Attract in the lower left. Tap Repulse in the upper right."
      : "Space/Mouse attract. X repulses. W/S or arrows steer.";
  }

  function levelTip(level) {
    if (level?.tip && typeof level.tip === "object") {
      return usesTouchControls() ? level.tip.touch : level.tip.desktop;
    }
    return level?.tip || controlsIntroText();
  }

  function desktopControlsHint() {
    return "W/S or Arrows steer | Space/Mouse attract | X repulse";
  }

  function isTutorialLevel(index = state.levelIndex) {
    return index < TUTORIAL_LEVEL_COUNT;
  }

  function mobileTutorialHintsActive() {
    return (
      usesTouchControls() &&
      state.mode === "playing" &&
      isTutorialLevel() &&
      getElapsedMs() <= MOBILE_TUTORIAL_HINT_MS
    );
  }

  function activeControlHintText() {
    if (state.adActive) return "Ad break...";
    if (state.mode !== "playing") return "";
    const tutorial = isTutorialLevel();
    if (usesTouchControls()) return tutorial && mobileTutorialHintsActive() ? levelTip(state.level) : "";
    return tutorial ? `${levelTip(state.level)} | ${desktopControlsHint()}` : desktopControlsHint();
  }

  function requestLandscapeMode() {
    if (!usesTouchControls()) return;
    try {
      if (!document.fullscreenElement) {
        const request = gameFrame?.requestFullscreen?.({ navigationUI: "hide" });
        request?.catch?.(() => {});
      }
    } catch {
      // Fullscreen is optional; browsers may reject it.
    }
    try {
      const orientation = screen.orientation;
      const lock = orientation?.lock?.("landscape-primary");
      lock?.catch?.(() => orientation?.lock?.("landscape")?.catch?.(() => {}));
    } catch {
      // iOS Safari commonly does not support orientation lock.
    }
  }

  function updateControlHint() {
    if (!controlHint) {
      updateMobileControls();
      return;
    }
    const text = activeControlHintText();
    if (controlHint.textContent !== text) controlHint.textContent = text;
    controlHint.classList.toggle("visible", Boolean(text));
    updateMobileControls();
  }

  function updateMobileControls() {
    const touchControls = usesTouchControls();
    document.body.classList.toggle("touch-controls", touchControls);
    if (!mobileControls) return;

    const teaching = touchControls && mobileTutorialHintsActive();
    const cues = teaching ? new Set(state.level?.tutorialCues ?? []) : new Set();
    if (teaching) {
      for (const cue of upcomingControlCues()) cues.add(cue);
    }
    mobileControls.classList.toggle("teach-gesture", teaching && cues.has("gesture"));
    mobileControls.classList.toggle("teach-attract", teaching && cues.has("attract"));
    mobileControls.classList.toggle("teach-pulse", teaching && cues.has("pulse"));
    mobileAttractButton?.classList.toggle("is-held", state.input.active && state.input.attractSource === "mobile");
    const pulseCooling = state.input.pulseCooldown > 0;
    const pulseCharge = clamp(state.input.pulseCooldown / PULSE_COOLDOWN, 0, 1);
    mobilePulseButton?.classList.toggle("is-cooling", pulseCooling);
    mobilePulseButton?.style.setProperty("--pulse-cooldown-scale", String(pulseCharge));
    mobilePulseButton?.style.setProperty("--pulse-cooldown-opacity", pulseCooling ? "1" : "0");
  }

  function upcomingControlCues() {
    if (state.mode !== "playing" || !state.player) return [];
    const cues = new Set();
    for (const item of state.items) {
      if (item.collected || item.open) continue;
      const dx = item.x - state.player.x;
      if (dx < 20 || dx > UPCOMING_CONTROL_WINDOW) continue;
      if (item.type === "key") cues.add("attract");
      if (item.type === "scrap" || item.type === "bomb" || item.type === "spring") cues.add("pulse");
    }
    return cues;
  }

  function isAttracting() {
    return state.mode === "playing" && Boolean(state.input.active || state.input.attractKey);
  }

  function isDangerousMetal(item) {
    return item?.type === "scrap" || item?.type === "bomb";
  }

  function isFinishBonusItem(item) {
    return item?.type === "scrap" || item?.type === "bomb";
  }

  function attractRiskLevel(item) {
    if (!isAttracting() || !state.player || !isDangerousMetal(item)) return 0;
    const dist = distance(state.player, item);
    const reach = ATTRACT_REACH * (item.type === "bomb" ? 1.18 : 1.08);
    return clamp(1 - dist / reach, 0, 1);
  }

  function pulseGrade(power) {
    if (power >= PULSE_PERFECT_POWER) return "perfect";
    if (power >= PULSE_GOOD_POWER) return "good";
    return "normal";
  }

  function pulseGradeRank(grade) {
    if (grade === "perfect") return 3;
    if (grade === "good") return 2;
    return 1;
  }

  function pulseGradeColor(grade, itemType = "scrap") {
    const effect = currentEffect();
    if (grade === "perfect") return effect.perfect;
    if (grade === "good") return itemType === "bomb" ? effect.danger : effect.good;
    if (itemType === "bomb") return effect.danger;
    if (itemType === "spring") return effect.spring;
    return effect.pulse;
  }

  function pulseGradeLabel(grade) {
    if (grade === "perfect") return "PERFECT";
    if (grade === "good") return "GOOD";
    return "HIT";
  }

  function starTimesForLevel(level) {
    const times = level?.starTimes ?? {};
    const three = Number(times.three);
    const two = Number(times.two);
    const one = Number(times.one);
    if (Number.isFinite(three) && Number.isFinite(two) && Number.isFinite(one) && three < two && two < one) {
      return { three, two, one };
    }
    return { three: 18, two: 26, one: 36 };
  }

  function scoreStarsForTime(seconds, level = state.level) {
    const times = starTimesForLevel(level);
    if (seconds <= times.three) return 3;
    if (seconds <= times.two) return 2;
    return 1;
  }

  function starTargetText(level) {
    const times = starTimesForLevel(level);
    return `3★ ${formatSeconds(times.three)} | 2★ ${formatSeconds(times.two)} | Safe ${formatSeconds(times.one)}`;
  }

  function formatSeconds(seconds) {
    return Number.isFinite(seconds) ? `${seconds.toFixed(1)}s` : "--";
  }

  function starLabel(stars) {
    return `${stars} star${stars === 1 ? "" : "s"}`;
  }

  function renderStars(container, stars) {
    container.textContent = "";
    container.setAttribute("aria-label", starLabel(stars));
    for (let i = 1; i <= 3; i += 1) {
      const star = document.createElement("span");
      star.className = i <= stars ? "star is-earned" : "star";
      star.textContent = i <= stars ? "★" : "☆";
      container.append(star);
    }
  }

  function isLevelCleared(index) {
    return (state.bestStars[index] ?? 0) > 0;
  }

  function isLevelUnlocked(index) {
    return index === 0 || index < state.unlockedLevel;
  }

  function clearedLevelCount() {
    return state.bestStars.reduce((count, stars) => count + (stars > 0 ? 1 : 0), 0);
  }

  function totalStars() {
    return state.bestStars.reduce((sum, stars) => sum + clamp(Math.floor(Number(stars) || 0), 0, 3), 0);
  }

  function maxStars() {
    return LEVELS.length * 3;
  }

  function continueLevelIndex() {
    return clamp(state.bestLevel, 0, LEVELS.length - 1);
  }

  function levelSelectCurrentIndex() {
    return state.levelSelectReturn === "title" ? continueLevelIndex() : state.levelIndex;
  }

  function recordLevelResult(index, stars, seconds) {
    const safeIndex = clamp(index, 0, LEVELS.length - 1);
    const safeStars = clamp(Math.floor(stars), 1, 3);
    const safeSeconds = Number.isFinite(seconds) && seconds > 0 ? Number(seconds.toFixed(3)) : null;
    state.bestStars[safeIndex] = Math.max(state.bestStars[safeIndex] ?? 0, safeStars);
    if (safeSeconds !== null && (!Number.isFinite(state.bestTimes[safeIndex]) || safeSeconds < state.bestTimes[safeIndex])) {
      state.bestTimes[safeIndex] = safeSeconds;
    }
    state.bestLevel = Math.max(state.bestLevel, safeIndex + 1);
    state.unlockedLevel = Math.max(state.unlockedLevel, Math.min(safeIndex + 2, LEVELS.length));
    syncProgressFromRecords();
  }

  function renderResultSummary(result) {
    resultSummary.hidden = !result;
    if (!result) return;
    renderStars(resultStars, result.stars);
    resultCoins.textContent = `+${result.coins}`;
    resultTime.textContent = formatSeconds(result.seconds);
    resultBest.textContent = state.bestTimes[result.levelIndex] ? formatSeconds(state.bestTimes[result.levelIndex]) : "--";
  }

  function renderLevelSelect() {
    levelGrid.textContent = "";
    levelSelectProgress.textContent = `${clearedLevelCount()}/${LEVELS.length} cleared`;
    levelSelectCoins.textContent = `${state.totalCoins} coins`;
    const currentIndex = levelSelectCurrentIndex();

    LEVELS.forEach((level, index) => {
      const slot = document.createElement("div");
      slot.className = "level-slot";
      slot.setAttribute("role", "listitem");

      const unlocked = isLevelUnlocked(index);
      const cleared = isLevelCleared(index);
      const stars = state.bestStars[index] ?? 0;
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "level-tile";
      tile.disabled = !unlocked;
      tile.dataset.levelIndex = String(index);
      tile.classList.toggle("is-current", index === currentIndex);
      tile.classList.toggle("is-cleared", cleared);
      tile.classList.toggle("is-locked", !unlocked);
      tile.setAttribute("aria-label", unlocked
        ? `Level ${index + 1}, ${level.name}, ${cleared ? starLabel(stars) : "not cleared"}`
        : `Level ${index + 1} locked`);

      const number = document.createElement("strong");
      number.textContent = String(index + 1);
      const starsText = document.createElement("span");
      starsText.className = "level-tile-stars";
      starsText.textContent = unlocked ? "★".repeat(stars).padEnd(3, "☆") : "LOCK";
      const status = document.createElement("span");
      status.className = "level-tile-status";
      status.textContent = unlocked ? (index === currentIndex ? "Current" : cleared ? "Clear" : "Open") : "Locked";

      tile.append(number, starsText, status);
      slot.append(tile);
      levelGrid.append(slot);
    });
  }

  function renderToggle(button, enabled) {
    button.textContent = enabled ? "On" : "Off";
    button.classList.toggle("is-off", !enabled);
    button.setAttribute("aria-pressed", String(enabled));
  }

  function renderSettings() {
    renderToggle(sfxToggleButton, state.sound);
    renderToggle(musicToggleButton, state.music);
  }

  function currentEffect() {
    return effectById(state.currentEffectId);
  }

  function isEffectOwned(effect) {
    return state.ownedEffectIds.includes(effect.id);
  }

  function isRewardedEffect(effect) {
    return effect.rewarded === true;
  }

  function effectStatusText(effect, stars) {
    if (state.currentEffectId === effect.id) return "Selected";
    if (isEffectOwned(effect)) return "Select";
    if (isRewardedEffect(effect)) return "Watch Ad";
    if (stars < effect.unlockStars) return `Need ${effect.unlockStars - stars}★`;
    if (state.totalCoins < effect.price) return `Need ${effect.price - state.totalCoins} coins`;
    return `Buy ${effect.price}`;
  }

  function renderEffectShop() {
    const stars = totalStars();
    skinStarProgress.textContent = `${stars}/${maxStars()} stars`;
    skinCoinBank.textContent = `${state.totalCoins} coins`;
    skinGrid.textContent = "";

    for (const effect of EFFECT_THEMES) {
      const owned = isEffectOwned(effect);
      const starUnlocked = stars >= effect.unlockStars;
      const selected = state.currentEffectId === effect.id;
      const canWatchAd = !owned && isRewardedEffect(effect);
      const canBuy = !owned && !isRewardedEffect(effect) && starUnlocked && state.totalCoins >= effect.price;
      const slot = document.createElement("div");
      slot.setAttribute("role", "listitem");
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "skin-tile";
      tile.dataset.effectId = effect.id;
      tile.classList.toggle("is-owned", owned);
      tile.classList.toggle("is-selected", selected);
      tile.classList.toggle("is-locked", !owned && !canBuy && !canWatchAd);
      tile.classList.toggle("is-buyable", canBuy);
      tile.classList.toggle("is-rewarded", canWatchAd);
      tile.setAttribute("aria-label", `${effect.name}, ${effectStatusText(effect, stars)}`);

      const preview = document.createElement("span");
      preview.className = "skin-preview";
      preview.dataset.effectId = effect.id;
      preview.style.setProperty("--effect-field", effect.field);
      preview.style.setProperty("--effect-pulse", effect.pulse);
      preview.style.setProperty("--effect-danger", effect.danger);
      preview.style.setProperty("--effect-image", `url("${ASSET_MANIFEST.images[effect.particle]}")`);

      const name = document.createElement("span");
      name.className = "skin-name";
      name.textContent = effect.name;

      const meta = document.createElement("span");
      meta.className = "skin-meta";
      meta.textContent = isRewardedEffect(effect)
        ? "Optional video reward"
        : effect.price > 0 ? `${effect.unlockStars}★ · ${effect.price} coins` : effect.description;

      const status = document.createElement("span");
      status.className = "skin-status";
      status.textContent = effectStatusText(effect, stars);

      tile.append(preview, name, meta, status);
      slot.append(tile);
      skinGrid.append(slot);
    }
  }

  function currentLevelName() {
    return LEVELS[state.levelIndex]?.name ?? "Magnet Rush";
  }

  function overlayKickerFor(kind) {
    if (kind === "title") return "Arcade Challenge";
    if (kind === "paused") return `${currentLevelName()} | Paused`;
    if (kind === "failed") return `${currentLevelName()} | Crash`;
    if (kind === "won") return `${currentLevelName()} | Clear`;
    if (kind === "complete") return "Run Complete";
    if (kind === "levels") return "Level Select";
    if (kind === "settings") return "Settings";
    if (kind === "effects") return "Effects";
    return currentLevelName();
  }

  function configureOverlayButton(button, label, kind, role = "") {
    button.textContent = label;
    button.hidden = !label;
    button.dataset.overlayMode = kind;
    button.dataset.actionRole = role;
    button.setAttribute("aria-label", label || role);
  }

  function showOverlay(kind, title, text, primaryText, secondaryText = "", tertiaryText = "", options = {}) {
    state.mode = kind;
    overlayKicker.textContent = overlayKickerFor(kind);
    overlayTitle.textContent = title;
    overlayText.textContent = text;
    const actionRoles = options.actionRoles ?? ["primary", "secondary", "tertiary", "quaternary", "quinary"];
    configureOverlayButton(primaryButton, primaryText, kind, actionRoles[0]);
    configureOverlayButton(secondaryButton, secondaryText, kind, actionRoles[1]);
    configureOverlayButton(tertiaryButton, tertiaryText, kind, actionRoles[2]);
    configureOverlayButton(quaternaryButton, options.quaternaryText ?? "", kind, actionRoles[3]);
    configureOverlayButton(quinaryButton, options.quinaryText ?? "", kind, actionRoles[4]);
    renderResultSummary(options.result ?? null);
    levelSelectPanel.hidden = kind !== "levels";
    settingsPanel.hidden = kind !== "settings";
    skinPanel.hidden = kind !== "effects";
    if (kind === "levels") renderLevelSelect();
    if (kind === "settings") renderSettings();
    if (kind === "effects") renderEffectShop();
    overlay.dataset.mode = kind;
    overlay.classList.remove(...OVERLAY_MODE_CLASSES);
    overlay.classList.add(`overlay--${kind}`);
    overlay.classList.toggle("title-screen", kind === "title");
    overlay.classList.remove("hidden");
    updateControlHint();
  }

  function hideOverlay() {
    overlay.classList.add("hidden");
    resultSummary.hidden = true;
    levelSelectPanel.hidden = true;
    settingsPanel.hidden = true;
    skinPanel.hidden = true;
  }

  function showTitleOverlay(text = controlsIntroText()) {
    showOverlay("title", "Magnet Rush", text, "Start", resources.ready ? "Levels" : "", resources.ready ? "Effects" : "", {
      actionRoles: ["start", "levels", "effects", "settings"],
      quaternaryText: resources.ready ? "Settings" : ""
    });
  }

  function showPauseOverlay() {
    showOverlay("paused", "Paused", "Take a breath, then jump back into the magnetic rush.", "Resume", "Restart", "Levels", {
      actionRoles: ["resume", "restart", "levels", "effects", "settings"],
      quaternaryText: "Effects",
      quinaryText: "Settings"
    });
  }

  function showFailedOverlay(reason) {
    state.lastFailReason = reason;
    showOverlay("failed", "Crashed", reason, "Retry", "", "Levels", {
      actionRoles: ["retry", "", "levels", "effects", "settings"],
      quaternaryText: "Effects",
      quinaryText: "Settings"
    });
  }

  function showCompleteOverlay() {
    showOverlay("complete", "All Levels Clear", `Nice run. You cleared ${LEVELS.length} short magnetic challenges.`, "Play Again", "Levels", "Effects", {
      actionRoles: ["playAgain", "levels", "effects", "settings"],
      quaternaryText: "Settings"
    });
  }

  function showWinOverlay(result) {
    state.lastResult = result;
    const nextLabel = result.levelIndex + 1 >= LEVELS.length ? "Finish Run" : "Next Level";
    const level = LEVELS[result.levelIndex];
    showOverlay(
      "won",
      "Level Clear",
      `Bank: ${state.totalCoins} coins | Targets: ${starTargetText(level)}`,
      nextLabel,
      "Replay",
      "Levels",
      {
        actionRoles: ["next", "replay", "levels", "effects", "settings"],
        quaternaryText: "Effects",
        quinaryText: "Settings",
        result
      }
    );
  }

  function showLevelSelect(returnMode = state.mode) {
    state.levelSelectReturn = returnMode === "playing" ? "paused" : returnMode;
    showOverlay("levels", "Level Select", "Pick any unlocked challenge.", "Back", "", "", {
      actionRoles: ["backLevels"]
    });
  }

  function returnFromLevelSelect() {
    if (state.levelSelectReturn === "paused") showPauseOverlay();
    else if (state.levelSelectReturn === "won" && state.lastResult) showWinOverlay(state.lastResult);
    else if (state.levelSelectReturn === "failed") showFailedOverlay(state.lastFailReason || "Try again.");
    else if (state.levelSelectReturn === "complete") showCompleteOverlay();
    else showTitleOverlay();
  }

  function showSettings(returnMode = state.mode) {
    state.settingsReturn = returnMode === "playing" ? "paused" : returnMode;
    showOverlay("settings", "Settings", "Tune audio for this run.", "Back", "", "", {
      actionRoles: ["backSettings"]
    });
  }

  function returnFromSettings() {
    if (state.settingsReturn === "paused") showPauseOverlay();
    else if (state.settingsReturn === "won" && state.lastResult) showWinOverlay(state.lastResult);
    else if (state.settingsReturn === "failed") showFailedOverlay(state.lastFailReason || "Try again.");
    else if (state.settingsReturn === "complete") showCompleteOverlay();
    else showTitleOverlay();
  }

  function showEffectShop(returnMode = state.mode) {
    state.effectReturn = returnMode === "playing" ? "paused" : returnMode;
    showOverlay("effects", "Effects", "Stars unlock new magnetic looks. Coins buy the trail.", "Back", "", "", {
      actionRoles: ["backEffects"]
    });
  }

  function returnFromEffectShop() {
    if (state.effectReturn === "paused") showPauseOverlay();
    else if (state.effectReturn === "won" && state.lastResult) showWinOverlay(state.lastResult);
    else if (state.effectReturn === "failed") showFailedOverlay(state.lastFailReason || "Try again.");
    else if (state.effectReturn === "complete") showCompleteOverlay();
    else showTitleOverlay();
  }

  function showToast(text, seconds = 2.2) {
    state.toastText = text;
    state.toastTimer = seconds;
    toastEl.textContent = text;
    toastEl.classList.add("visible");
  }

  function setLevel(index) {
    state.levelIndex = (index + LEVELS.length) % LEVELS.length;
    state.level = LEVELS[state.levelIndex];
    state.items = state.level.items.map(cloneItem);
    state.player = {
      x: state.level.spawn.x,
      y: state.level.spawn.y,
      vx: BASE_SPEED * 0.9,
      vy: 0,
      r: 15,
      coins: 0,
      hasKey: false,
      invuln: 0,
      slowTimer: 0
    };
    state.cameraX = 0;
    state.chaseX = state.level.chase ? state.player.x - state.level.chase.startBehind : null;
    state.pulse = null;
    state.shake = 0;
    state.flash = 0;
    state.particles = [];
    state.floatTexts = [];
    state.levelStartTime = performance.now();
    audio.stopLoop("attractLoop");
    audio.stopLoop("chaseWarningLoop");
    state.input.active = false;
    state.input.pointerId = null;
    state.input.attractSource = null;
    state.input.steerActive = false;
    state.input.steerPointerId = null;
    state.input.attractKey = false;
    state.input.keyboardY = 0;
    state.input.pulseCooldown = 0;
    state.input.targetY = state.player.y;
    mobilePulseButton?.classList.remove("is-tapping");
    updateMobileControls();
    levelLabel.textContent = `Level ${state.levelIndex + 1}/${LEVELS.length}`;
    objectiveLabel.textContent = state.level.objective;
    jumpInput.max = String(LEVELS.length);
    jumpInput.value = String(state.levelIndex + 1);
    updateCoinLabel();
    if (state.levelIndex >= TUTORIAL_LEVEL_COUNT) {
      showToast(levelTip(state.level), 2.6);
    } else {
      state.toastTimer = 0;
      toastEl.classList.remove("visible");
    }
  }

  function updateCoinLabel() {
    coinLabel.textContent = `${state.totalCoins + (state.player?.coins ?? 0)} coins`;
  }

  function updateSoundButton() {
    const anyAudio = state.sound || state.music;
    soundButton.textContent = anyAudio ? "Sound" : "Muted";
    soundButton.classList.toggle("muted", !anyAudio);
    soundButton.setAttribute("aria-label", anyAudio ? "Mute all audio" : "Enable all audio");
  }

  function applyAudioSettings() {
    updateSoundButton();
    renderSettings();
    audio.syncSettings();
    saveGame();
  }

  function unlockAudioFromInput() {
    if (state.audioUnlocked) return;
    state.audioUnlocked = true;
    audio.syncSettings();
  }

  function stopGameplayLoops() {
    audio.stopLoop("attractLoop");
    audio.stopLoop("chaseWarningLoop");
  }

  function stopAllAudioForAd() {
    audio.stopAllLoops();
  }

  function startGameplayLoops() {
    audio.syncSettings();
  }

  function playChaseIntro() {
    if (!state.level?.chase) return;
    window.setTimeout(() => {
      if (state.mode === "playing" && state.level?.chase) playSound("bossIntro");
    }, 130);
  }

  function playResultStarCount(stars) {
    const earnedStars = clamp(Math.floor(Number(stars) || 0), 0, 3);
    for (let i = 0; i < earnedStars; i += 1) {
      window.setTimeout(() => {
        if (state.mode === "won" && state.lastResult?.stars === stars) playSound("starCount");
      }, 260 + i * 180);
    }
  }

  function startLevelAudio() {
    playSound("start");
    playChaseIntro();
    startGameplayLoops();
  }

  function adLockedControls() {
    return [
      primaryButton,
      secondaryButton,
      tertiaryButton,
      quaternaryButton,
      quinaryButton,
      pauseButton,
      soundButton,
      sfxToggleButton,
      musicToggleButton,
      mobileAttractButton,
      mobilePulseButton
    ].filter(Boolean);
  }

  function setAdActive(active) {
    state.adActive = active;
    state.audioSuppressed = active;
    document.body.classList.toggle("ad-active", active);
    for (const button of adLockedControls()) {
      button.disabled = active;
    }
    if (active) {
      state.input.active = false;
      state.input.pointerId = null;
      state.input.attractSource = null;
      state.input.steerActive = false;
      state.input.steerPointerId = null;
      state.input.attractKey = false;
      state.input.keyboardY = 0;
      mobilePulseButton?.classList.remove("is-tapping");
      stopAllAudioForAd();
    } else {
      audio.syncSettings();
    }
    updateControlHint();
  }

  async function runPlatformAd(kind, reason) {
    if (state.adActive) return false;
    const wasPlaying = state.mode === "playing";
    if (wasPlaying) {
      stopGameplayLoops();
      Platform.gameplayStop();
    }
    setAdActive(true);
    try {
      if (kind === "rewarded") {
        return await Platform.rewardedBreak(reason);
      }
      await Platform.commercialBreak(reason);
      return true;
    } catch {
      return false;
    } finally {
      setAdActive(false);
      if (wasPlaying && state.mode === "playing") {
        startGameplayLoops();
        Platform.gameplayStart();
      }
    }
  }

  function commercialBreakEligible(reason, result = null) {
    if (MOCK_ADS) return true;
    if (state.adActive) return false;
    const now = performance.now();
    if (now - state.lastCommercialAt < COMMERCIAL_COOLDOWN_MS) return false;
    if (reason === "betweenLevels") {
      const clearedIndex = result?.levelIndex ?? state.levelIndex;
      if (clearedIndex + 1 >= LEVELS.length) return false;
      return clearedIndex >= FIRST_COMMERCIAL_LEVEL_INDEX && state.levelsSinceCommercial >= COMMERCIAL_LEVEL_INTERVAL;
    }
    if (reason === "resume") {
      return state.startedOnce && state.levelIndex >= FIRST_COMMERCIAL_LEVEL_INDEX;
    }
    return false;
  }

  async function maybeShowCommercialBreak(reason, result = null) {
    if (!commercialBreakEligible(reason, result)) return false;
    state.lastCommercialAt = performance.now();
    state.levelsSinceCommercial = 0;
    await runPlatformAd("commercial", reason);
    return true;
  }

  function startLevel(index = state.levelIndex) {
    requestLandscapeMode();
    setLevel(index);
    hideOverlay();
    state.mode = "playing";
    updateControlHint();
    state.startedOnce = true;
    startLevelAudio();
    Platform.gameplayStart();
  }

  function restartLevel() {
    if (state.adActive) return;
    playSound("retry");
    Platform.gameplayStop();
    startLevel(state.levelIndex);
  }

  function nextLevel() {
    const next = state.levelIndex + 1;
    if (next >= LEVELS.length) {
      state.levelIndex = 0;
      saveGame();
      showCompleteOverlay();
      return;
    }
    startLevel(next);
  }

  async function continueAfterWin() {
    if (state.adActive) return;
    await maybeShowCommercialBreak("betweenLevels", state.lastResult);
    nextLevel();
  }

  function jumpToLevelFromInput() {
    if (state.adActive) return;
    const requested = Number.parseInt(jumpInput.value, 10);
    const target = clamp(Number.isFinite(requested) ? requested : state.levelIndex + 1, 1, LEVELS.length) - 1;
    if (state.mode === "playing") Platform.gameplayStop();
    startLevel(target);
    jumpInput.blur();
  }

  function isTypingTarget(target) {
    return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
  }

  function fail(reason, soundType = "fail") {
    if (state.mode !== "playing") return;
    state.mode = "failed";
    state.shake = 0.35;
    state.flash = 0.28;
    stopGameplayLoops();
    playSound(soundType);
    Platform.gameplayStop();
    showFailedOverlay(reason);
  }

  function win() {
    if (state.mode !== "playing") return;
    const seconds = Math.max(1, (performance.now() - state.levelStartTime) / 1000);
    const stars = scoreStarsForTime(seconds, state.level);
    const coins = state.player.coins;
    const levelIndex = state.levelIndex;
    state.totalCoins += state.player.coins;
    recordLevelResult(levelIndex, stars, seconds);
    saveGame();
    stopGameplayLoops();
    playSound("win");
    Platform.gameplayStop();
    state.levelsSinceCommercial += 1;
    showWinOverlay({ levelIndex, stars, coins, seconds });
    playResultStarCount(stars);
  }

  function pause() {
    if (state.mode !== "playing") return;
    state.pausedElapsedMs = getElapsedMs();
    stopGameplayLoops();
    Platform.gameplayStop();
    showPauseOverlay();
  }

  async function resume() {
    if (state.adActive) return;
    await maybeShowCommercialBreak("resume");
    hideOverlay();
    state.mode = "playing";
    startGameplayLoops();
    state.levelStartTime = performance.now() - state.pausedElapsedMs;
    Platform.gameplayStart();
  }

  function getElapsedMs() {
    return performance.now() - state.levelStartTime;
  }

  function pointerToTrackY(event) {
    const rect = canvas.getBoundingClientRect();
    const ratio = clamp((event.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    const bounds = trackBoundsAt();
    return bounds.top + PLAYER_TRACK_RADIUS + ratio * (bounds.bottom - bounds.top - PLAYER_TRACK_RADIUS * 2);
  }

  function setPointerTarget(event) {
    const y = pointerToTrackY(event);
    const drag = (y - state.input.pressTrackY) * POINTER_DRAG_SCALE;
    state.input.targetY = clampToTrack(state.input.pressPlayerY + drag);
  }

  function setSteerTarget(event) {
    const y = pointerToTrackY(event);
    const drag = (y - state.input.steerPressTrackY) * TOUCH_STEER_DRAG_SCALE;
    state.input.targetY = clampToTrack(state.input.steerPressPlayerY + drag);
  }

  function beginAttract(source, pointerId = null) {
    if (state.adActive || state.mode !== "playing") return false;
    if (!state.input.active && !state.input.attractKey) {
      playSound("attractStart");
      audio.startLoop("attractLoop");
    }
    state.input.active = true;
    state.input.pointerId = pointerId;
    state.input.attractSource = source;
    updateMobileControls();
    return true;
  }

  function stopAttract({ source = null, pointerId = null } = {}) {
    if (!state.input.active) return false;
    if (source && state.input.attractSource !== source) return false;
    if (pointerId !== null && state.input.pointerId !== pointerId) return false;

    state.input.active = false;
    state.input.pointerId = null;
    state.input.attractSource = null;
    if (!state.input.attractKey) audio.stopLoop("attractLoop");
    updateMobileControls();
    return true;
  }

  function startAttract(event) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    if (state.adActive) return;
    if (state.mode === "title") startLevel(continueLevelIndex());
    else if (state.mode === "failed") startLevel(state.levelIndex);
    else if (state.mode === "won") continueAfterWin();
    else if (state.mode === "complete") startLevel(0);
    if (state.mode !== "playing") return;

    if (usesTouchControls() && event.pointerType !== "mouse") {
      state.input.steerActive = true;
      state.input.steerPointerId = event.pointerId;
      state.input.steerPressTrackY = pointerToTrackY(event);
      state.input.steerPressPlayerY = state.player.y;
      state.input.targetY = state.player.y;
      setSteerTarget(event);
      event.currentTarget.setPointerCapture?.(event.pointerId);
      return;
    }

    state.input.pressTrackY = pointerToTrackY(event);
    state.input.pressPlayerY = state.player.y;
    state.input.targetY = state.player.y;
    beginAttract("canvas", event.pointerId);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function movePointer(event) {
    if (state.input.steerActive && state.input.steerPointerId === event.pointerId) {
      event.preventDefault();
      setSteerTarget(event);
      return;
    }
    if (!state.input.active || state.input.pointerId !== event.pointerId) return;
    event.preventDefault();
    setPointerTarget(event);
  }

  function endAttract(event) {
    if (state.input.steerActive && state.input.steerPointerId === event.pointerId) {
      event.preventDefault();
      state.input.steerActive = false;
      state.input.steerPointerId = null;
      return;
    }
    if (!state.input.active || state.input.pointerId !== event.pointerId) return;
    event.preventDefault();
    stopAttract({ source: "canvas", pointerId: event.pointerId });
  }

  function startMobileAttract(event) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    if (state.adActive) return;
    if (state.mode === "title") startLevel(continueLevelIndex());
    else if (state.mode === "failed") startLevel(state.levelIndex);
    else if (state.mode === "won") continueAfterWin();
    else if (state.mode === "complete") startLevel(0);
    if (!beginAttract("mobile", event.pointerId)) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function endMobileAttract(event) {
    event.preventDefault();
    event.stopPropagation();
    stopAttract({ source: "mobile", pointerId: event.pointerId });
  }

  function pulseFromMobile(event) {
    event.preventDefault();
    event.stopPropagation();
    if (state.adActive) return;
    if (state.mode !== "playing") return;
    if (createPulse()) {
      mobilePulseButton?.classList.add("is-tapping");
      window.setTimeout(() => mobilePulseButton?.classList.remove("is-tapping"), 130);
    }
  }

  function createPulse() {
    if (state.adActive || state.mode !== "playing" || !state.player || state.input.pulseCooldown > 0) return false;
    state.pulse = {
      x: state.player.x,
      y: state.player.y,
      age: 0,
      duration: 0.4,
      radius: PULSE_RADIUS,
      bestGrade: "normal",
      rewardRank: 0
    };
    state.input.pulseCooldown = PULSE_COOLDOWN;
    state.shake = Math.max(state.shake, 0.1);
    playSound("pulse");
    const effect = currentEffect();
    spawnBurst(state.player.x, state.player.y, effect.pulse, 18, 120, effect.particle);
    updateMobileControls();
    return true;
  }

  function update(dt) {
    if (state.toastTimer > 0) {
      state.toastTimer -= dt;
      if (state.toastTimer <= 0) toastEl.classList.remove("visible");
    }
    if (state.adActive || state.mode !== "playing") {
      updateParticles(dt);
      updateFloatTexts(dt);
      return;
    }

    const p = state.player;
    state.shake = Math.max(0, state.shake - dt);
    state.flash = Math.max(0, state.flash - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    p.slowTimer = Math.max(0, p.slowTimer - dt);
    state.input.pulseCooldown = Math.max(0, state.input.pulseCooldown - dt);

    const attract = state.input.active || state.input.attractKey;
    const keyboardForce = state.input.keyboardY * KEYBOARD_VERTICAL_ACCEL;
    const followTouchTarget = state.input.steerActive || state.input.attractSource === "canvas";
    const touchSteering = state.input.steerActive;
    const followStiffness = touchSteering ? TOUCH_STEER_FOLLOW_STIFFNESS : POINTER_FOLLOW_STIFFNESS;
    const followAccel = touchSteering ? TOUCH_STEER_ACCEL : VERTICAL_ACCEL;
    const targetForce = followTouchTarget
      ? clamp((state.input.targetY - p.y) * followStiffness, -followAccel, followAccel)
      : 0;
    const targetSpeed = p.slowTimer > 0 ? SLOW_SPEED : BASE_SPEED;
    p.vy += (targetForce + keyboardForce) * dt;
    p.vx += (targetSpeed - p.vx) * dt * (p.slowTimer > 0 ? 2.7 : 1.55);
    p.vy *= Math.exp(-(touchSteering ? TOUCH_STEER_DAMPING : VERTICAL_DAMPING) * dt);
    const maxVerticalSpeed = touchSteering ? TOUCH_STEER_MAX_SPEED : VERTICAL_MAX_SPEED;
    p.vy = clamp(p.vy, -maxVerticalSpeed, maxVerticalSpeed);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    resolveTrackCollision(p);

    updateItems(dt, attract);
    updatePulse(dt);
    updateChase(dt);
    updateParticles(dt);
    updateFloatTexts(dt);
    updateControlHint();

    const maxCameraX = Math.max(0, state.level.length - WIDTH);
    const targetCameraX = clamp(p.x - PLAYER_X_ON_SCREEN, 0, maxCameraX);
    const cameraEase = clamp(dt * 8.5, 0, 1);
    state.cameraX += (targetCameraX - state.cameraX) * cameraEase;
    state.cameraX = clamp(state.cameraX, 0, maxCameraX);
    if (p.x > state.level.length - 72) win();
  }

  function resolveTrackCollision(p) {
    const bounds = trackBoundsAt(p.x);
    const minY = bounds.top + PLAYER_TRACK_RADIUS;
    const maxY = bounds.bottom - PLAYER_TRACK_RADIUS;
    if (p.y < minY) {
      p.y = minY;
      if (p.vy < 0) p.vy = 0;
    } else if (p.y > maxY) {
      p.y = maxY;
      if (p.vy > 0) p.vy = 0;
    }
  }

  function updateChase(dt) {
    if (!state.level.chase || state.chaseX === null) return;
    const p = state.player;
    const chase = state.level.chase;
    const gapBeforeMove = p.x - state.chaseX;
    const targetGap = chase.targetGap ?? 110;
    const catchup = Math.max(0, chase.catchup ?? 42);
    const pressure = clamp((gapBeforeMove - targetGap) / 220, -0.55, 1.35);
    const speed = Math.max(40, chase.speed + pressure * catchup);
    state.chaseX += speed * dt;
    const gap = p.x - state.chaseX;
    if (gap < p.r + 18) {
      fail(`${chase.name} caught you. Keep your momentum.`);
      return;
    }
    if (gap < 150) {
      state.flash = Math.max(state.flash, 0.08);
    }
  }

  function updateItems(dt, attract) {
    const p = state.player;
    for (const item of state.items) {
      if (item.collected || item.open) continue;
      if (item.cooldown > 0) item.cooldown -= dt;

      if (item.type === "spike") {
        if (circleRect(p.x, p.y, p.r * 0.78, item.x, item.y, item.w, item.h)) {
          fail("Spikes are not magnetic. Thread the gap.", "spike");
        }
        continue;
      }

      if (item.type === "gate") {
        if (p.hasKey && item.locked) {
          item.locked = false;
          playSound("gateOpen");
        }
        if (!item.locked) {
          item.open = p.x > item.x - 20;
          continue;
        }
        if (circleRect(p.x, p.y, p.r, item.x, item.y, item.w, item.h)) {
          fail("The gate needs a key.", "gateLocked");
        }
        continue;
      }

      const dx = p.x - item.x;
      const dy = p.y - item.y;
      const dist = Math.hypot(dx, dy) || 1;

      if (attract && item.metal) {
        const reach = item.type === "coin" || item.type === "key" ? COLLECT_REACH : ATTRACT_REACH;
        if (dist < reach) {
          let strength = (1 - dist / reach) * (item.fixed ? 44 : 820 / (item.mass || 1));
          if (isDangerousMetal(item)) strength *= state.level?.hazardPressure ?? 1;
          const nx = dx / dist;
          const ny = dy / dist;
          if (item.fixed) {
            p.vx -= nx * strength * dt * 0.22;
            p.vy -= ny * strength * dt * 0.62;
          } else {
            item.vx += nx * strength * dt;
            item.vy += ny * strength * dt;
          }
        }
      }

      if (!item.fixed) {
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        item.vx *= Math.pow(0.1, dt);
        item.vy *= Math.pow(0.1, dt);
        item.y = clamp(item.y, TRACK_TOP + (item.r || 15), TRACK_BOTTOM - (item.r || 15));
        if (awardFinishBonus(item)) continue;
      }

      handleItemCollision(item);
    }
  }

  function updatePulse(dt) {
    if (!state.pulse) return;
    const pulse = state.pulse;
    pulse.age += dt;
    const p = state.player;
    for (const item of state.items) {
      if (item.collected || item.open || item._pulseHit === pulse) continue;
      if (!item.metal || item.type === "coin" || item.type === "key") continue;
      const dx = item.x - pulse.x;
      const dy = item.y - pulse.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist > pulse.radius) continue;
      const nx = dx / dist;
      const ny = dy / dist;
      const power = 1 - dist / pulse.radius;
      const grade = pulseGrade(power);
      const rank = pulseGradeRank(grade);
      item._pulseHit = pulse;
      if (rank > pulseGradeRank(pulse.bestGrade)) pulse.bestGrade = grade;
      if (item.type === "spring") {
        if (item.cooldown <= 0) {
          p.vx += 150 + power * 230 + (rank - 1) * 42;
          p.vy -= ny * 250 + 90;
          item.cooldown = 0.55;
          playSound("spring");
          spawnPulseImpact(item, grade);
          applyPulseReward(pulse, grade, item.x, item.y, item.type, { power, forward: true });
        }
        continue;
      }
      if (item.type === "gate") continue;
      if (!item.fixed) {
        item.vx += nx * (420 + 420 * power + (rank - 1) * 110);
        item.vy += ny * (320 + 320 * power + (rank - 1) * 82);
        if (isFinishBonusItem(item) && nx > 0.18) item.finishBonusEligible = true;
        playSound(item.type === "bomb" ? "bombWarning" : "scrapThrow");
        spawnPulseImpact(item, grade);
        applyPulseReward(pulse, grade, item.x, item.y, item.type, {
          power,
          forward: nx >= PULSE_SPEED_REWARD_FORWARD
        });
      }
    }
    if (pulse.age > pulse.duration) state.pulse = null;
  }

  function spawnPulseImpact(item, grade) {
    const rank = pulseGradeRank(grade);
    const color = pulseGradeColor(grade, item.type);
    const count = item.type === "spring" ? 18 + rank * 5 : 8 + rank * 6;
    const speed = item.type === "bomb" ? 105 + rank * 34 : 95 + rank * 38;
    spawnBurst(item.x, item.y, color, count, speed, currentEffect().particle);

    if (grade !== "normal") {
      const label = item.type === "spring" ? `${pulseGradeLabel(grade)} BOOST` : pulseGradeLabel(grade);
      spawnFloatText(item.x, item.y - 28, label, color);
    }

    if (item.type === "bomb") {
      state.flash = Math.max(state.flash, grade === "perfect" ? 0.12 : 0.06);
    }
    if (grade === "perfect") {
      spawnBurst(item.x, item.y, currentEffect().perfect, 10, 160, currentEffect().particle);
    }
  }

  function applyPulseReward(pulse, grade, x, y, itemType, options = {}) {
    const rank = pulseGradeRank(grade);
    if (itemType !== "scrap" && itemType !== "bomb" && itemType !== "spring") return;
    if (rank < 2 || rank <= pulse.rewardRank) return;
    if (itemType !== "spring" && (!options.forward || options.power < PULSE_SPEED_REWARD_POWER)) return;
    pulse.rewardRank = rank;
    const bonus = rank === 3 ? PULSE_PERFECT_BOOST : PULSE_GOOD_BOOST;
    state.player.vx = Math.max(state.player.vx, BASE_SPEED + bonus);
    state.player.vy *= 0.84;
    state.player.slowTimer = Math.max(0, state.player.slowTimer - (rank === 3 ? 0.22 : 0.12));
    state.shake = Math.max(state.shake, rank === 3 ? 0.18 : 0.1);
    spawnFloatText(x + 10, y - 48, rank === 3 ? "HIT +BOOST" : "HIT +SPEED", "#2ee7a8");
  }

  function awardFinishBonus(item) {
    if (!isFinishBonusItem(item) || !item.finishBonusEligible || item.finishBonusAwarded) return false;
    if (item.vx <= BASE_SPEED * 0.45) return false;
    if (item.x < state.level.length - 76) return false;

    item.finishBonusAwarded = true;
    item.collected = true;
    state.player.coins += FINISH_BONUS_COINS;
    updateCoinLabel();
    playSound("coin");
    const label = `${item.type === "bomb" ? "BOMB" : "SCRAP"} FINISH +${FINISH_BONUS_COINS}`;
    const x = Math.min(item.x, state.level.length - 46);
    const y = clamp(item.y - 28, TRACK_TOP + 18, TRACK_BOTTOM - 18);
    spawnBurst(x, y, item.type === "bomb" ? "#ff5c7a" : "#9de6ff", 24, 165, currentEffect().particle);
    spawnFloatText(x, y, label, "#ffd34d");
    showToast(`${item.type === "bomb" ? "Bomb" : "Scrap"} hit the finish. +${FINISH_BONUS_COINS} coins`, 1.6);
    return true;
  }

  function handleItemCollision(item) {
    const p = state.player;
    if (item.type === "coin") {
      if (collectsItem(p, item)) {
        item.collected = true;
        p.coins += 1;
        updateCoinLabel();
        playSound("coin");
        spawnBurst(item.x, item.y, "#ffd34d", 10, 75);
      }
      return;
    }

    if (item.type === "key") {
      if (collectsItem(p, item)) {
        item.collected = true;
        p.hasKey = true;
        playSound("key");
        showToast("Key collected. Gate is open.", 1.8);
        spawnBurst(item.x, item.y, "#45d7ff", 14, 95);
      }
      return;
    }

    if (item.type === "boost") {
      if (item.cooldown <= 0 && circleRect(p.x, p.y, p.r, item.x - item.w / 2, item.y - item.h / 2, item.w, item.h)) {
        item.cooldown = 0.65;
        p.vx = Math.max(p.vx, BASE_SPEED + 260);
        p.vy *= 0.45;
        state.shake = Math.max(state.shake, 0.07);
        playSound("boost");
        spawnBurst(item.x, item.y, "#2ee7a8", 18, 145);
      }
      return;
    }

    if (item.type === "portal") {
      if (item.cooldown <= 0 && distance(p, item) < p.r + item.r) {
        const mate = state.items.find(other => other !== item && other.type === "portal" && other.pair === item.pair);
        if (mate) {
          item.cooldown = 0.95;
          mate.cooldown = 0.95;
          p.x = mate.x + 46;
          p.y = clampToTrack(mate.y);
          p.vx = Math.max(p.vx, BASE_SPEED + 150);
          p.vy *= 0.3;
          state.cameraX = clamp(p.x - PLAYER_X_ON_SCREEN, 0, Math.max(0, state.level.length - WIDTH));
          state.shake = Math.max(state.shake, 0.1);
          playSound("portal");
          window.setTimeout(() => playSound("portalExit"), 90);
          spawnBurst(item.x, item.y, "#b66cff", 18, 130);
          spawnBurst(mate.x, mate.y, "#7ee8ff", 20, 150);
        }
      }
      return;
    }

    if (item.type === "bomb") {
      item.spin += 0.12;
      if (distance(p, item) < p.r * 0.8 + item.r * 0.9) {
        p.slowTimer = Math.max(p.slowTimer, 0.9);
        p.vx = Math.min(p.vx, 38);
        fail("The bomb was too close. Repulse before contact.", "bomb");
      }
      return;
    }

    if (item.type === "block") {
      if (circleRect(p.x, p.y, p.r, item.x - item.w / 2, item.y - item.h / 2, item.w, item.h)) {
        fail("Heavy magnetic barriers need a clean lane.", "spike");
      }
      return;
    }

    if (item.type === "scrap") {
      if (circleRect(p.x, p.y, p.r, item.x - item.w / 2, item.y - item.h / 2, item.w, item.h)) {
        if (Math.abs(item.vx) > 145 || Math.abs(item.vy) > 145) {
          item.collected = true;
          playSound("scrap");
          spawnBurst(item.x, item.y, "#9de6ff", 18, 120);
          return;
        }
        if (!state.level.chase) {
          fail("Scrap clogs the lane. Pull, then release to throw it.", "scrap");
          return;
        }
        if (p.invuln <= 0) {
          p.x -= 16;
          p.vx = Math.min(p.vx, 42);
          p.vy += p.y < item.y ? -110 : 110;
          p.invuln = 0.22;
          p.slowTimer = Math.max(p.slowTimer, 0.68);
          state.shake = Math.max(state.shake, 0.06);
          spawnBurst(item.x, item.y, "#9de6ff", 8, 70);
        }
      }
    }
  }

  function updateParticles(dt) {
    for (const particle of state.particles) {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= Math.pow(0.18, dt);
      particle.vy *= Math.pow(0.18, dt);
    }
    state.particles = state.particles.filter(p => p.life > 0);
  }

  function updateFloatTexts(dt) {
    for (const text of state.floatTexts) {
      text.life -= dt;
      text.x += text.vx * dt;
      text.y += text.vy * dt;
      text.vy -= 4 * dt;
    }
    state.floatTexts = state.floatTexts.filter(text => text.life > 0);
  }

  function spawnBurst(x, y, color, count, speed, shape = "spark") {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.85);
      state.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        r: 1.5 + Math.random() * 2.5,
        life: 0.24 + Math.random() * 0.34,
        maxLife: 0.58,
        color,
        shape
      });
    }
  }

  function spawnFloatText(x, y, text, color) {
    state.floatTexts.push({
      x,
      y,
      text,
      color,
      vx: 10 + Math.random() * 18,
      vy: -34 - Math.random() * 10,
      life: 0.78,
      maxLife: 0.78
    });
  }

  function atlasImage(name) {
    return resources.images[name];
  }

  function atlasFrame(atlasName, frameName) {
    return resources.atlases[atlasName]?.frames?.[frameName];
  }

  function drawSprite(atlasName, frameName, x, y, w, h, options = {}) {
    const image = atlasImage(atlasName);
    const frameData = atlasFrame(atlasName, frameName);
    if (!image || !frameData) return false;
    const frame = frameData.frame;
    ctx.save();
    ctx.translate(x, y);
    if (options.rotation) ctx.rotate(options.rotation);
    if (options.alpha !== undefined) ctx.globalAlpha *= options.alpha;
    if (options.blend) ctx.globalCompositeOperation = options.blend;
    ctx.drawImage(image, frame.x, frame.y, frame.w, frame.h, -w / 2, -h / 2, w, h);
    ctx.restore();
    return true;
  }

  function drawSpriteRect(atlasName, frameName, x, y, w, h, options = {}) {
    return drawSprite(atlasName, frameName, x + w / 2, y + h / 2, w, h, options);
  }

  function currentBackground() {
    return null;
  }

  function currentTrack() {
    return resources.images.track1;
  }

  function trackBoundsAt() {
    return {
      top: TRACK_TOP,
      bottom: TRACK_BOTTOM
    };
  }

  function clampToTrack(y, radius = PLAYER_TRACK_RADIUS) {
    const bounds = trackBoundsAt();
    return clamp(y, bounds.top + radius, bounds.bottom - radius);
  }

  function visualScrollX() {
    if (!state.player || !state.level) return state.cameraX;
    const spawnX = state.level.spawn?.x ?? 0;
    return Math.max(state.cameraX, state.player.x - spawnX);
  }

  function portalFrame(item) {
    const code = String(item.pair ?? "a").charCodeAt(0);
    return code % 2 ? "portal_a" : "portal_b";
  }

  function sparkFrame(color) {
    if (color === "#ffd34d") return "spark_gold";
    if (color === "#ff5c7a") return "spark_red";
    if (color === "#ffd34d" || color === "#ffeaa0") return "spark_yellow";
    return "spark_cyan";
  }

  function drawParticleShape(p, alpha) {
    if (!p.shape || p.shape === "spark") return false;
    const image = resources.images[p.shape];
    if (!image) return false;
    const size = Math.max(18, p.r * 18);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate((p.x + p.y + p.life * 90) * 0.025);
    ctx.globalAlpha *= alpha;
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(image, -size / 2, -size / 2, size, size);
    ctx.restore();
    return true;
  }

  function draw() {
    ctx.setTransform(state.pixelRatio, 0, 0, state.pixelRatio, 0, 0);
    const shakeX = (Math.random() - 0.5) * state.shake * 18;
    const shakeY = (Math.random() - 0.5) * state.shake * 12;
    ctx.save();
    ctx.translate(shakeX, shakeY);
    drawBackground();
    ctx.translate(-state.cameraX, 0);
    drawTrack();
    drawChase();
    drawFinish();
    drawAttractRisks();
    for (const item of state.items) drawItem(item);
    drawPulse();
    drawPlayer();
    drawParticles();
    drawFloatTexts();
    ctx.restore();
    drawVignette();
    if (state.flash > 0) {
      ctx.fillStyle = `rgba(255, 92, 122, ${state.flash * 0.35})`;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
  }

  function drawBackground() {
    const background = currentBackground();
    const baseGradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    baseGradient.addColorStop(0, "#0c1730");
    baseGradient.addColorStop(0.58, "#0a2031");
    baseGradient.addColorStop(1, "#0a1320");
    ctx.fillStyle = baseGradient;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    if (background) {
      const tileH = HEIGHT;
      const tileW = Math.max(WIDTH, Math.round(background.width * (tileH / background.height)));
      const worldScroll = state.cameraX;
      const offset = -(((worldScroll % tileW) + tileW) % tileW);
      ctx.save();
      ctx.globalAlpha = 1;
      for (let x = offset - tileW; x < WIDTH + tileW; x += tileW) {
        ctx.drawImage(background, x, 0, tileW, tileH);
      }
      ctx.restore();
    }

    if (!background) {
      ctx.strokeStyle = "rgba(110, 194, 255, 0.055)";
      ctx.lineWidth = 1;
      const worldScroll = state.cameraX;
      for (let x = -((worldScroll % 64) + 64); x < WIDTH + 64; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 88, HEIGHT);
        ctx.stroke();
      }
    }
  }

  function drawTrack() {
    const left = state.cameraX - 96;
    const right = state.cameraX + WIDTH + 96;
    const trackHeight = TRACK_BOTTOM - TRACK_TOP;
    const trackImage = currentTrack();

    if (trackImage) {
      const tileH = HEIGHT;
      const tileW = Math.max(WIDTH, Math.round(trackImage.width * (tileH / trackImage.height)));
      const start = Math.floor(left / tileW) * tileW;
      ctx.save();
      for (let x = start; x < right + tileW; x += tileW) {
        ctx.drawImage(trackImage, x, 0, tileW, tileH);
      }
      ctx.restore();
      return;
    }

    const hasBackground = Boolean(currentBackground());

    if (!hasBackground) {
      const trackGradient = ctx.createLinearGradient(0, TRACK_TOP, 0, TRACK_BOTTOM);
      trackGradient.addColorStop(0, "rgba(18, 48, 76, 0.82)");
      trackGradient.addColorStop(0.48, "rgba(15, 45, 72, 0.74)");
      trackGradient.addColorStop(1, "rgba(11, 32, 52, 0.82)");
      ctx.fillStyle = trackGradient;
      ctx.fillRect(left, TRACK_TOP, right - left, trackHeight);
    } else {
      ctx.fillStyle = "rgba(4, 11, 20, 0.14)";
      ctx.fillRect(left, TRACK_TOP, right - left, trackHeight);
    }

    ctx.fillStyle = hasBackground ? "rgba(126, 232, 255, 0.08)" : "rgba(156, 242, 255, 0.09)";
    for (let y = TRACK_TOP + 42; y < TRACK_BOTTOM; y += 42) {
      ctx.fillRect(left, y, right - left, 1);
    }

    if (!hasBackground) {
      const start = Math.floor(left / 112) * 112;
      for (let x = start; x < right; x += 112) {
        ctx.fillStyle = "rgba(126, 232, 255, 0.045)";
        ctx.fillRect(x, TRACK_TOP + 4, 1, trackHeight - 8);
        ctx.fillStyle = "rgba(126, 232, 255, 0.12)";
        ctx.fillRect(x + 30, TRACK_TOP + 9, 38, 4);
        ctx.fillRect(x + 52, TRACK_BOTTOM - 13, 38, 4);
        ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
        ctx.fillRect(x + 4, TRACK_BOTTOM - 5, 74, 2);
      }

      ctx.fillStyle = "rgba(5, 12, 22, 0.82)";
      ctx.fillRect(left, TRACK_TOP - 9, right - left, 12);
      ctx.fillRect(left, TRACK_BOTTOM - 3, right - left, 12);
    }

    if (!hasBackground) {
      ctx.strokeStyle = "rgba(156, 242, 255, 0.38)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(left, TRACK_TOP);
      ctx.lineTo(right, TRACK_TOP);
      ctx.moveTo(left, TRACK_BOTTOM);
      ctx.lineTo(right, TRACK_BOTTOM);
      ctx.stroke();

      ctx.strokeStyle = "rgba(67, 238, 190, 0.24)";
      ctx.lineWidth = 2;
      ctx.strokeRect(0, TRACK_TOP, state.level.length, trackHeight);
    }
  }

  function drawChase() {
    if (!state.level.chase || state.chaseX === null) return;
    const x = state.chaseX;
    const pulse = 0.5 + Math.sin(performance.now() * 0.014) * 0.5;
    const gradient = ctx.createLinearGradient(x - 54, 0, x + 34, 0);
    gradient.addColorStop(0, "rgba(255, 92, 122, 0)");
    gradient.addColorStop(0.45, `rgba(255, 92, 122, ${0.22 + pulse * 0.12})`);
    gradient.addColorStop(1, "rgba(255, 92, 122, 0.72)");
    ctx.fillStyle = gradient;
    ctx.fillRect(x - 58, TRACK_TOP, 92, TRACK_BOTTOM - TRACK_TOP);

    if (drawSprite("gameplay", "chase_wall", x, (TRACK_TOP + TRACK_BOTTOM) / 2, 88, TRACK_BOTTOM - TRACK_TOP + 30, {
      alpha: 0.96 + pulse * 0.04
    })) {
      ctx.save();
      ctx.translate(x + 20, TRACK_TOP + 76);
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = "rgba(255, 245, 248, 0.9)";
      ctx.font = "900 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(state.level.chase.name.toUpperCase(), 0, 0);
      ctx.restore();
      return;
    }

    ctx.fillStyle = "#ff5c7a";
    roundRect(x - 10, TRACK_TOP + 8, 20, TRACK_BOTTOM - TRACK_TOP - 16, 8);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 214, 223, 0.85)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, TRACK_TOP + 42, 10 + pulse * 3, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.translate(x + 18, TRACK_TOP + 76);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = "rgba(255, 245, 248, 0.84)";
    ctx.font = "900 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(state.level.chase.name.toUpperCase(), 0, 0);
    ctx.restore();
  }

  function drawFinish() {
    const x = state.level.length - 45;
    ctx.fillStyle = "rgba(46, 231, 168, 0.22)";
    ctx.fillRect(x, TRACK_TOP, 36, TRACK_BOTTOM - TRACK_TOP);
    ctx.fillStyle = "#2ee7a8";
    for (let y = TRACK_TOP; y < TRACK_BOTTOM; y += 18) {
      ctx.fillRect(x + ((y / 18) % 2 ? 18 : 0), y, 18, 18);
    }
  }

  function drawAttractRisks() {
    if (!isAttracting() || !state.player) return;
    const now = performance.now();
    const p = state.player;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const item of state.items) {
      if (item.collected || item.open || !isDangerousMetal(item)) continue;
      const risk = attractRiskLevel(item);
      if (risk <= 0) continue;
      const bomb = item.type === "bomb";
      const color = bomb ? "#ff5c7a" : "#7ee8ff";
      const alpha = 0.18 + risk * 0.48;

      ctx.save();
      ctx.setLineDash([7, 7]);
      ctx.lineDashOffset = -now * 0.03;
      ctx.strokeStyle = withAlpha(color, alpha);
      ctx.lineWidth = 1.5 + risk * 3;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(item.x, item.y);
      ctx.stroke();
      ctx.restore();

      const pulse = Math.sin(now * 0.018 + item.x) * 4;
      const radius = (item.r || Math.max(item.w || 0, item.h || 0) * 0.5 || 18) + 16 + risk * 14 + pulse;
      ctx.strokeStyle = withAlpha(color, bomb ? 0.32 + risk * 0.46 : 0.18 + risk * 0.34);
      ctx.lineWidth = bomb ? 3.2 : 2.2;
      ctx.beginPath();
      ctx.arc(item.x, item.y, radius, 0, Math.PI * 2);
      ctx.stroke();

      if (bomb && risk > 0.45) {
        ctx.fillStyle = withAlpha("#ff5c7a", 0.08 + risk * 0.08);
        ctx.beginPath();
        ctx.arc(item.x, item.y, radius * 0.72, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawItem(item) {
    if (item.collected || item.open) return;
    ctx.save();
    const risk = attractRiskLevel(item);
    if (risk > 0) {
      const t = performance.now() * 0.028 + item.x * 0.04;
      const wobble = (item.type === "bomb" ? 3.4 : 2.2) * risk;
      ctx.translate(Math.sin(t) * wobble, Math.cos(t * 1.3) * wobble);
    }
    if (item.type === "coin") drawCoin(item);
    if (item.type === "key") drawKey(item);
    if (item.type === "scrap") drawScrap(item);
    if (item.type === "block") drawBlock(item);
    if (item.type === "bomb") drawBomb(item);
    if (item.type === "spike") drawSpike(item);
    if (item.type === "spring") drawSpring(item);
    if (item.type === "gate") drawGate(item);
    if (item.type === "boost") drawBoost(item);
    if (item.type === "portal") drawPortal(item);
    ctx.restore();
  }

  function drawCoin(item) {
    if (drawSprite("gameplay", "coin", item.x, item.y, 48, 48, {
      rotation: performance.now() * 0.0015 + item.x * 0.01
    })) return;
    ctx.fillStyle = "#ffd34d";
    ctx.beginPath();
    ctx.arc(item.x, item.y, item.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#fff2a8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(item.x, item.y, item.r - 4, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawKey(item) {
    if (drawSprite("gameplay", "key", item.x, item.y, 72, 56, {
      rotation: Math.sin(performance.now() * 0.004 + item.x) * 0.08
    })) return;
    ctx.strokeStyle = "#7ee8ff";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(item.x - 7, item.y, 7, 0, Math.PI * 2);
    ctx.moveTo(item.x, item.y);
    ctx.lineTo(item.x + 18, item.y);
    ctx.moveTo(item.x + 12, item.y);
    ctx.lineTo(item.x + 12, item.y + 8);
    ctx.stroke();
  }

  function drawScrap(item) {
    if (drawSprite("gameplay", "scrap_light", item.x, item.y, 58, 58, {
      rotation: (item.x + item.y) * 0.004
    })) return;
    ctx.translate(item.x, item.y);
    ctx.rotate((item.x + item.y) * 0.004);
    ctx.fillStyle = "#7f95a8";
    roundRect(-item.w / 2, -item.h / 2, item.w, item.h, 8);
    ctx.fill();
    ctx.fillStyle = "#b8c9d8";
    ctx.fillRect(-item.w / 2 + 5, -item.h / 2 + 6, item.w - 10, 5);
    ctx.fillStyle = "#526678";
    ctx.fillRect(-item.w / 2 + 8, 3, item.w - 16, 7);
    ctx.strokeStyle = "#d5e7f7";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-item.w / 2 + 6, -item.h / 2 + 3);
    ctx.lineTo(-item.w / 2 + 14, -item.h / 2 - 4);
    ctx.lineTo(-item.w / 2 + 20, -item.h / 2 + 4);
    ctx.moveTo(item.w / 2 - 6, item.h / 2 - 4);
    ctx.lineTo(item.w / 2 + 3, item.h / 2 + 2);
    ctx.stroke();
  }

  function drawBlock(item) {
    if (drawSprite("gameplay", "obstacle_heavy", item.x, item.y, 78, 94)) return;
    ctx.translate(item.x, item.y);
    ctx.fillStyle = "rgba(255, 92, 122, 0.2)";
    roundRect(-item.w / 2 - 8, -item.h / 2 - 6, item.w + 16, item.h + 12, 10);
    ctx.fill();
    ctx.fillStyle = "#273041";
    roundRect(-item.w / 2, -item.h / 2, item.w, item.h, 7);
    ctx.fill();
    ctx.strokeStyle = "#ff5c7a";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = "#ff5c7a";
    ctx.fillRect(-item.w / 2 + 6, -item.h / 2 + 8, item.w - 12, 6);
    ctx.fillRect(-item.w / 2 + 6, item.h / 2 - 14, item.w - 12, 6);
    ctx.strokeStyle = "#ffd34d";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-7, -8);
    ctx.lineTo(1, 0);
    ctx.lineTo(-7, 8);
    ctx.moveTo(6, -8);
    ctx.lineTo(14, 0);
    ctx.lineTo(6, 8);
    ctx.stroke();
  }

  function drawBomb(item) {
    if (drawSprite("gameplay", "bomb", item.x, item.y, 62, 62, {
      rotation: item.spin || 0
    })) return;
    ctx.translate(item.x, item.y);
    ctx.rotate(item.spin || 0);
    ctx.fillStyle = "#2f3549";
    ctx.beginPath();
    ctx.arc(0, 0, item.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ff5c7a";
    ctx.fillRect(-3, -item.r - 8, 6, 10);
    ctx.strokeStyle = "#ffb0bf";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-7, -2);
    ctx.lineTo(7, 2);
    ctx.moveTo(4, -8);
    ctx.lineTo(-4, 8);
    ctx.stroke();
  }

  function drawSpike(item) {
    if (drawSprite("gameplay", "spike_strip", item.x + item.w / 2, item.y + item.h / 2 + 2, item.w + 32, 62)) return;
    ctx.fillStyle = "#ff5c7a";
    ctx.beginPath();
    const count = Math.max(3, Math.floor(item.w / 18));
    const step = item.w / count;
    ctx.moveTo(item.x, item.y + item.h);
    for (let i = 0; i < count; i += 1) {
      ctx.lineTo(item.x + i * step + step / 2, item.y);
      ctx.lineTo(item.x + (i + 1) * step, item.y + item.h);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
    ctx.fillRect(item.x, item.y + item.h, item.w, 5);
  }

  function drawSpring(item) {
    if (drawSprite("gameplay", "spring_pad", item.x, item.y, 70, 58, {
      alpha: item.cooldown > 0 ? 0.76 : 1
    })) return;
    ctx.translate(item.x, item.y);
    ctx.strokeStyle = item.cooldown > 0 ? "#ffeaa0" : "#ffd34d";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let i = 0; i < 5; i += 1) {
      const y = -16 + i * 8;
      ctx.lineTo(i % 2 ? 13 : -13, y);
    }
    ctx.stroke();
    ctx.fillStyle = "#6bdcff";
    ctx.fillRect(-17, -22, 34, 5);
    ctx.fillRect(-17, 18, 34, 5);
  }

  function drawGate(item) {
    const centerY = item.y + item.h / 2;
    const visualTop = TRACK_TOP - 8;
    const visualBottom = TRACK_BOTTOM + 10;
    const visualHeight = visualBottom - visualTop;
    const centerX = item.x + item.w / 2;
    const gateColor = item.locked ? "#7ee8ff" : "#2ee7a8";

    ctx.save();
    ctx.fillStyle = item.locked ? "rgba(126, 232, 255, 0.16)" : "rgba(46, 231, 168, 0.12)";
    roundRect(item.x - 3, visualTop, item.w + 6, visualHeight, 7);
    ctx.fill();
    ctx.strokeStyle = item.locked ? "rgba(126, 232, 255, 0.72)" : "rgba(46, 231, 168, 0.58)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = gateColor;
    ctx.fillRect(centerX - 2, visualTop + 6, 4, visualHeight - 12);
    ctx.restore();

    if (drawSprite("gameplay", item.locked ? "gate_locked" : "gate_open", centerX, centerY, 86, item.h + 42, {
      alpha: item.locked ? 1 : 0.88
    })) return;
    ctx.fillStyle = item.locked ? "rgba(126, 232, 255, 0.38)" : "rgba(46, 231, 168, 0.2)";
    roundRect(item.x, item.y, item.w, item.h, 6);
    ctx.fill();
    ctx.strokeStyle = item.locked ? "#7ee8ff" : "#2ee7a8";
    ctx.lineWidth = 3;
    ctx.stroke();
    if (item.locked) {
      ctx.fillStyle = "#ffd34d";
      roundRect(item.x + 7, centerY - 12, 20, 24, 5);
      ctx.fill();
      ctx.strokeStyle = "#7b5b13";
      ctx.beginPath();
      ctx.arc(item.x + 17, centerY - 10, 7, Math.PI, 0);
      ctx.stroke();
    }
  }

  function drawBoost(item) {
    if (drawSprite("gameplay", "boost_pad", item.x, item.y, 96, 54, {
      alpha: item.cooldown > 0 ? 0.72 : 1
    })) return;
    const glow = item.cooldown > 0 ? 0.14 : 0.34;
    ctx.translate(item.x, item.y);
    ctx.fillStyle = `rgba(46, 231, 168, ${glow})`;
    roundRect(-item.w / 2 - 7, -item.h / 2 - 5, item.w + 14, item.h + 10, 8);
    ctx.fill();
    ctx.fillStyle = item.cooldown > 0 ? "#5a8f86" : "#2ee7a8";
    roundRect(-item.w / 2, -item.h / 2, item.w, item.h, 6);
    ctx.fill();
    ctx.fillStyle = "#061413";
    for (let i = 0; i < 2; i += 1) {
      const offset = -13 + i * 20;
      ctx.beginPath();
      ctx.moveTo(offset - 5, -7);
      ctx.lineTo(offset + 8, 0);
      ctx.lineTo(offset - 5, 7);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawPortal(item) {
    const t = performance.now() * 0.004 + item.x * 0.01;
    const active = item.cooldown <= 0;
    if (drawSprite("gameplay", portalFrame(item), item.x, item.y, 72, 72, {
      rotation: t * 0.4,
      alpha: active ? 1 : 0.5
    })) return;
    ctx.translate(item.x, item.y);
    ctx.rotate(t);
    ctx.strokeStyle = active ? "#b66cff" : "rgba(182, 108, 255, 0.38)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, item.r, 0.2, Math.PI * 1.42);
    ctx.stroke();
    ctx.rotate(-t * 1.7);
    ctx.strokeStyle = active ? "#7ee8ff" : "rgba(126, 232, 255, 0.34)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, item.r - 8, Math.PI * 0.85, Math.PI * 2.2);
    ctx.stroke();
    ctx.fillStyle = active ? "rgba(126, 232, 255, 0.18)" : "rgba(126, 232, 255, 0.08)";
    ctx.beginPath();
    ctx.arc(0, 0, item.r - 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.font = "900 10px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(item.pair).toUpperCase(), 0, 0);
  }

  function drawPulse() {
    if (!state.pulse) return;
    const t = state.pulse.age / state.pulse.duration;
    const frameIndex = clamp(Math.floor(t * 8) + 1, 1, 8);
    const frameName = `shockwave_0${frameIndex}`;
    const grade = state.pulse.bestGrade || "normal";
    const color = pulseGradeColor(grade);
    const drewSprite = drawSprite("vfx", frameName, state.pulse.x, state.pulse.y, state.pulse.radius * 2.2 * (0.45 + t), state.pulse.radius * 2.2 * (0.45 + t), {
      alpha: 1 - t,
      blend: "lighter"
    });
    const ringAlpha = grade === "normal" ? 0.78 : 0.95;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = withAlpha(color, (1 - t) * (drewSprite ? 0.48 : ringAlpha));
    ctx.lineWidth = (drewSprite ? 3 : 5) * (1 - t) + 1;
    ctx.beginPath();
    ctx.arc(state.pulse.x, state.pulse.y, state.pulse.radius * t, 0, Math.PI * 2);
    ctx.stroke();
    if (grade !== "normal") {
      ctx.strokeStyle = withAlpha(color, (1 - t) * 0.85);
      ctx.lineWidth = grade === "perfect" ? 5 : 3;
      ctx.beginPath();
      ctx.arc(state.pulse.x, state.pulse.y, state.pulse.radius * (0.34 + t * 0.68), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlayer() {
    const p = state.player;
    if (!p) return;
    const effect = currentEffect();
    const attract = state.mode === "playing" && (state.input.active || state.input.attractKey);
    if (attract) {
      drawSprite("vfx", "magnet_field_soft", p.x, p.y, 224, 224, {
        alpha: 0.72,
        blend: "lighter"
      });
      const radius = 108 + Math.sin(performance.now() * 0.014) * 5;
      const gradient = ctx.createRadialGradient(p.x, p.y, 16, p.x, p.y, radius);
      gradient.addColorStop(0, withAlpha(effect.field, 0.26));
      gradient.addColorStop(1, withAlpha(effect.field, 0));
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    const releasePose = state.pulse && state.pulse.age < 0.18;
    if (drawSprite("gameplay", releasePose ? "robot_release" : attract ? "robot_attract" : "robot_idle", p.x, p.y, 92, 92)) {
      if (releasePose) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = withAlpha(effect.pulse, 0.7);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 38, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (p.slowTimer > 0) {
        ctx.fillStyle = `rgba(255, 92, 122, ${clamp(p.slowTimer, 0, 0.7)})`;
        ctx.beginPath();
        ctx.moveTo(p.x - 26, p.y - 10);
        ctx.lineTo(p.x - 52, p.y);
        ctx.lineTo(p.x - 26, p.y + 10);
        ctx.closePath();
        ctx.fill();
      }
      return;
    }

    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.slowTimer > 0) {
      ctx.fillStyle = `rgba(255, 92, 122, ${clamp(p.slowTimer, 0, 0.7)})`;
      ctx.beginPath();
      ctx.moveTo(-24, -10);
      ctx.lineTo(-42, 0);
      ctx.lineTo(-24, 10);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = "#101923";
    roundRect(-18, -14, 36, 28, 8);
    ctx.fill();
    ctx.fillStyle = attract ? effect.field : effect.pulse;
    roundRect(-12, -9, 24, 18, 5);
    ctx.fill();
    ctx.fillStyle = "#06111b";
    ctx.fillRect(-6, -3, 4, 5);
    ctx.fillRect(4, -3, 4, 5);
    ctx.strokeStyle = "#ff5c7a";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-17, -16);
    ctx.lineTo(-26, -24);
    ctx.moveTo(17, -16);
    ctx.lineTo(26, -24);
    ctx.stroke();
    ctx.fillStyle = "#ffd34d";
    ctx.beginPath();
    ctx.arc(-26, -24, 4, 0, Math.PI * 2);
    ctx.arc(26, -24, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawParticles() {
    for (const p of state.particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      if (drawParticleShape(p, alpha)) continue;
      if (drawSprite("vfx", sparkFrame(p.color), p.x, p.y, p.r * 13, p.r * 13, {
        alpha,
        blend: "lighter"
      })) continue;
      ctx.fillStyle = withAlpha(p.color, alpha);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawFloatTexts() {
    if (!state.floatTexts.length) return;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "900 12px system-ui, sans-serif";
    for (const text of state.floatTexts) {
      const alpha = clamp(text.life / text.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(5, 12, 20, 0.78)";
      ctx.strokeText(text.text, text.x, text.y);
      ctx.fillStyle = text.color;
      ctx.fillText(text.text, text.x, text.y);
    }
    ctx.restore();
  }

  function drawVignette() {
    const gradient = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, 120, WIDTH / 2, HEIGHT / 2, 390);
    gradient.addColorStop(0, "rgba(0,0,0,0)");
    gradient.addColorStop(1, "rgba(0,0,0,0.16)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function withAlpha(hex, alpha) {
    const value = hex.replace("#", "");
    const r = parseInt(value.slice(0, 2), 16);
    const g = parseInt(value.slice(2, 4), 16);
    const b = parseInt(value.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function collectsItem(player, item) {
    return distance(player, item) <= PLAYER_COLLECT_RADIUS + (item.collectR ?? item.r);
  }

  function circleRect(cx, cy, cr, rx, ry, rw, rh) {
    const nx = clamp(cx, rx, rx + rw);
    const ny = clamp(cy, ry, ry + rh);
    return Math.hypot(cx - nx, cy - ny) <= cr;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function loop(now) {
    const dt = Math.min(0.033, (now - state.lastTime) / 1000 || 0);
    state.lastTime = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  function overlaySoundForAction(action) {
    return action === "backLevels" || action === "backSettings" || action === "backEffects" || action === "restart" || action === "replay"
      ? "back"
      : "ui";
  }

  function handleOverlayAction(action) {
    if (state.adActive) return;
    playSound(overlaySoundForAction(action));
    if (action === "start") startLevel(continueLevelIndex());
    else if (action === "resume") resume();
    else if (action === "next") continueAfterWin();
    else if (action === "playAgain") startLevel(0);
    else if (action === "retry") startLevel(state.levelIndex);
    else if (action === "replay") startLevel(state.levelIndex);
    else if (action === "restart") restartLevel();
    else if (action === "levels") showLevelSelect(state.mode);
    else if (action === "settings") showSettings(state.mode);
    else if (action === "effects") showEffectShop(state.mode);
    else if (action === "backLevels") returnFromLevelSelect();
    else if (action === "backSettings") returnFromSettings();
    else if (action === "backEffects") returnFromEffectShop();
    else startLevel(state.levelIndex);
  }

  function unlockEffect(effect, message) {
    state.ownedEffectIds = Array.from(new Set([...state.ownedEffectIds, effect.id]));
    state.currentEffectId = effect.id;
    updateCoinLabel();
    saveGame();
    playSound("skinUnlock");
    renderEffectShop();
    showToast(message, 1.6);
  }

  async function unlockRewardedEffect(effect) {
    if (state.adActive) return;
    showToast(`Watch an ad to unlock ${effect.name}.`, 1.1);
    const completed = await runPlatformAd("rewarded", `effect:${effect.id}`);
    if (!completed) {
      const text = Platform.id === "local"
        ? "Reward ads are unavailable in this build."
        : "Ad not completed. No reward used.";
      showToast(text, 1.9);
      return;
    }
    unlockEffect(effect, `${effect.name} unlocked.`);
  }

  function selectOrBuyEffect(effect) {
    const stars = totalStars();
    if (isEffectOwned(effect)) {
      state.currentEffectId = effect.id;
      saveGame();
      renderEffectShop();
      showToast(`${effect.name} equipped.`, 1.4);
      return;
    }
    if (isRewardedEffect(effect)) {
      unlockRewardedEffect(effect);
      return;
    }
    if (stars < effect.unlockStars) {
      showToast(`Earn ${effect.unlockStars - stars} more stars to unlock ${effect.name}.`, 1.9);
      return;
    }
    if (state.totalCoins < effect.price) {
      showToast(`Need ${effect.price - state.totalCoins} more coins for ${effect.name}.`, 1.9);
      return;
    }
    state.totalCoins -= effect.price;
    unlockEffect(effect, `${effect.name} unlocked.`);
  }

  [primaryButton, secondaryButton, tertiaryButton, quaternaryButton, quinaryButton].forEach(button => {
    button.addEventListener("click", () => handleOverlayAction(button.dataset.actionRole));
  });

  window.addEventListener("pointerdown", unlockAudioFromInput, { capture: true });
  window.addEventListener("touchstart", unlockAudioFromInput, { capture: true, passive: true });
  window.addEventListener("keydown", unlockAudioFromInput, { capture: true });

  levelGrid.addEventListener("click", event => {
    if (state.adActive) return;
    const tile = event.target.closest(".level-tile");
    if (!tile || tile.disabled) return;
    const index = Number.parseInt(tile.dataset.levelIndex, 10);
    if (!Number.isFinite(index) || !isLevelUnlocked(index)) return;
    playSound("ui");
    startLevel(index);
  });

  skinGrid.addEventListener("click", event => {
    if (state.adActive) return;
    const tile = event.target.closest(".skin-tile");
    if (!tile) return;
    const effect = effectById(tile.dataset.effectId);
    playSound("ui");
    selectOrBuyEffect(effect);
  });

  pauseButton.addEventListener("click", () => {
    if (state.adActive) return;
    playSound("ui");
    pause();
  });

  soundButton.addEventListener("click", () => {
    if (state.adActive) return;
    playSound("ui");
    const enabled = !(state.sound || state.music);
    state.sound = enabled;
    state.music = enabled;
    applyAudioSettings();
  });

  sfxToggleButton.addEventListener("click", () => {
    if (state.adActive) return;
    const enabled = !state.sound;
    state.sound = enabled;
    applyAudioSettings();
    if (enabled) playSound("ui");
  });

  musicToggleButton.addEventListener("click", () => {
    if (state.adActive) return;
    playSound("ui");
    state.music = !state.music;
    applyAudioSettings();
  });

  jumpButton.addEventListener("click", event => {
    event.stopPropagation();
    if (state.adActive) return;
    playSound("ui");
    jumpToLevelFromInput();
  });

  jumpInput.addEventListener("focus", () => jumpInput.select());
  jumpInput.addEventListener("keydown", event => {
    event.stopPropagation();
    if (event.code === "Enter") {
      event.preventDefault();
      jumpToLevelFromInput();
    }
  });

  canvas.addEventListener("pointerdown", startAttract);
  canvas.addEventListener("pointermove", movePointer);
  canvas.addEventListener("pointerup", endAttract);
  canvas.addEventListener("pointercancel", endAttract);
  canvas.addEventListener("contextmenu", event => event.preventDefault());

  mobileAttractButton?.addEventListener("pointerdown", startMobileAttract);
  mobileAttractButton?.addEventListener("pointerup", endMobileAttract);
  mobileAttractButton?.addEventListener("pointercancel", endMobileAttract);
  mobileAttractButton?.addEventListener("contextmenu", event => event.preventDefault());

  mobilePulseButton?.addEventListener("pointerdown", pulseFromMobile);
  mobilePulseButton?.addEventListener("contextmenu", event => event.preventDefault());

  window.addEventListener("keydown", event => {
    if (isTypingTarget(event.target)) return;
    if (state.adActive) {
      event.preventDefault();
      return;
    }
    if (event.repeat) return;
    if (event.code === "Space") {
      event.preventDefault();
      if (state.mode === "title") startLevel(continueLevelIndex());
      if (!state.input.attractKey && !state.input.active && state.mode === "playing") {
        playSound("attractStart");
        audio.startLoop("attractLoop");
      }
      state.input.attractKey = true;
    }
    if (event.code === "KeyX" && state.mode === "playing") {
      event.preventDefault();
      createPulse();
    }
    if (event.code === "ArrowUp" || event.code === "KeyW") state.input.keyboardY = -1;
    if (event.code === "ArrowDown" || event.code === "KeyS") state.input.keyboardY = 1;
    if (event.code === "KeyP" || event.code === "Escape") {
      if (state.mode === "playing") pause();
      else if (state.mode === "paused") resume();
      else if (state.mode === "levels") returnFromLevelSelect();
    }
    if (event.code === "KeyR") startLevel(state.levelIndex);
  });

  window.addEventListener("keyup", event => {
    if (event.code === "Space") {
      event.preventDefault();
      state.input.attractKey = false;
      if (!state.input.active) audio.stopLoop("attractLoop");
    }
    if ((event.code === "ArrowUp" || event.code === "KeyW") && state.input.keyboardY < 0) state.input.keyboardY = 0;
    if ((event.code === "ArrowDown" || event.code === "KeyS") && state.input.keyboardY > 0) state.input.keyboardY = 0;
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state.mode === "playing") pause();
  });

  window.addEventListener("resize", () => {
    resizeCanvas();
    updateControlHint();
  });
  window.addEventListener("orientationchange", () => {
    resizeCanvas();
    updateControlHint();
  });

  async function init() {
    document.body.classList.toggle("dev-tools", SHOW_DEV_TOOLS);
    loadSave();
    updateSoundButton();
    resizeCanvas();
    setLevel(0);
    primaryButton.disabled = true;
    showOverlay("title", "Magnet Rush", "Loading local assets...", "Loading");
    await loadAssets();
    primaryButton.disabled = false;
    showTitleOverlay();
    audio.syncSettings();
    Platform.gameLoadingFinished();
    state.lastTime = performance.now();
    requestAnimationFrame(loop);
  }

  init();
})();
