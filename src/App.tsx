import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  type FormEvent,
} from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import {
  Wifi,
  Battery,
  BatteryWarning,
  Volume2,
  VolumeX,
  Lock,
  Phone,
  PhoneIncoming,
  Camera,
  Image as ImageIcon,
  Video,
  Play,
  Pause,
  RotateCcw,
  AlertTriangle,
  ChevronRight,
  X,
  MapPin,
  Clock,
  Info,
  RefreshCw,
  Eye,
  MoreVertical,
  BookOpen,
} from "lucide-react";
import { BedroomScene, type InteractableId } from "./scene/BedroomScene";
import { type CameraMode, type LookTarget } from "./scene/CameraDirector";
import { CanvasFx } from "./components/CanvasFx";
import { audioEngine } from "./game/audioEngine";
import storyData from "./game/story-act1.json";
import type {
  StoryData,
  StoryNode,
  GameState,
  GalleryItem,
  StoryChoice,
  StoryImage,
  Character,
  AudioClip,
  ChatMessage,
  FxProfile,
} from "./types";

const story = storyData as StoryData;

type FxMode = "normal" | "tension" | "glitch" | "death" | "rewind";

const INTERACTABLE_LABELS: Record<InteractableId, string> = {
  phone: "Móvil",
  lamp: "Lámpara",
  switch: "Interruptor",
  book: "Diario",
  door: "Puerta",
  blinds: "Persiana",
  wardrobe: "Armario",
  mirror: "Espejo",
};

const LOOK_CHIPS: ReadonlyArray<{
  target: NonNullable<LookTarget>;
  label: string;
}> = [
  { target: "nightstand", label: "Mesilla" },
  { target: "door", label: "Puerta" },
  { target: "window", label: "Ventana" },
  { target: "wardrobe", label: "Armario" },
];

const getClockTime = (): string =>
  new Date().toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
  });

const getImageSrc = (img: StoryImage): string => {
  if (img.filename.startsWith("/") || img.filename.startsWith("http")) {
    return img.filename;
  }
  if (img.filename.startsWith("images/")) {
    return `${import.meta.env.BASE_URL}${img.filename}`;
  }
  return `${import.meta.env.BASE_URL}images/${img.filename}`;
};

const clampBattery = (value: number): number =>
  Math.max(0, Math.min(100, value));

const createInitialState = (muted: boolean): GameState => ({
  playerName: "",
  currentNodeId: story.startNodeId,
  battery: 84,
  trust: 0,
  deaths: 0,
  flags: {},
  inspectedClues: [],
  history: [story.startNodeId],
  muted,
  started: false,
});

function VoiceWave({ active }: { active: boolean }) {
  return (
    <span
      className={`voice-wave${active ? " is-playing" : ""}`}
      aria-hidden="true"
    >
      <span />
      <span />
      <span />
      <span />
      <span />
    </span>
  );
}

export function App() {
  // Mobile story state
  const [game, setGame] = useState<GameState>(() =>
    createInitialState(audioEngine.isMuted())
  );
  const [nameInput, setNameInput] = useState("");
  const [realTime, setRealTime] = useState(getClockTime);
  const [lastCheckpointId, setLastCheckpointId] = useState<string>(
    story.startNodeId
  );
  const [visibleMsgCount, setVisibleMsgCount] = useState(0);
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const [selectedGallery, setSelectedGallery] = useState<GalleryItem | null>(
    null
  );
  const [isRewinding, setIsRewinding] = useState(false);
  const [playingClipId, setPlayingClipId] = useState<string | null>(null);

  // 3D Bedroom POV state
  const [cameraMode, setCameraMode] = useState<CameraMode>("title");
  const [lookTarget, setLookTarget] = useState<LookTarget | null>(null);
  const [hoveredId, setHoveredId] = useState<InteractableId | null>(null);
  const [lampOn, setLampOn] = useState(true);
  const [ceilingOn, setCeilingOn] = useState(false);
  const [blindsOpen, setBlindsOpen] = useState(false);
  const [doorAngle, setDoorAngle] = useState(0);
  const [wardrobeOpen, setWardrobeOpen] = useState(false);
  const [phoneBuzzing, setPhoneBuzzing] = useState(false);
  const [showSilhouette, setShowSilhouette] = useState(false);
  const [lightsFlicker, setLightsFlicker] = useState(false);
  const [tension, setTension] = useState(0.08);
  const [shakeIntensity, setShakeIntensity] = useState(0);

  // Narrative POV progression & overlays
  const [knockDone, setKnockDone] = useState(false);
  const [hallwayDone, setHallwayDone] = useState(false);
  const [diaryRead, setDiaryRead] = useState(false);
  const [diaryOpen, setDiaryOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Refs for timers & lifecycle tracking
  const lastTickSecRef = useRef<number | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const rewindTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const diaryKnockTimerRef = useRef<number | null>(null);
  const autoKnockTimerRef = useRef<number | null>(null);
  const mirrorTimerRef = useRef<number | null>(null);
  const cutsceneVoiceTimerRef = useRef<number | null>(null);
  const shakeResetTimerRef = useRef<number | null>(null);
  const lastTriggeredNodeRef = useRef<string | null>(null);
  const autoKnockScheduledRef = useRef(false);
  const knockDoneRef = useRef(false);
  const hallwayDoneRef = useRef(false);

  useEffect(() => {
    knockDoneRef.current = knockDone;
  }, [knockDone]);

  useEffect(() => {
    hallwayDoneRef.current = hallwayDone;
  }, [hallwayDone]);

  const nodeMap = useMemo(() => {
    const map = new Map<string, StoryNode>();
    for (const node of story.nodes) map.set(node.id, node);
    return map;
  }, []);

  const imageMap = useMemo(() => {
    const map = new Map<string, StoryImage>();
    for (const img of story.images) map.set(img.id, img);
    return map;
  }, []);

  const charMap = useMemo(() => {
    const map = new Map<string, Character>();
    for (const ch of story.characters) map.set(ch.id, ch);
    return map;
  }, []);

  const clipMap = useMemo(() => {
    const map = new Map<string, AudioClip>();
    for (const clip of story.audioClips) map.set(clip.id, clip);
    return map;
  }, []);

  const currentNode: StoryNode =
    nodeMap.get(game.currentNodeId) ??
    nodeMap.get(story.startNodeId) ??
    story.nodes[0];

  const phoneOpen = cameraMode === "phone";
  const isHijacked =
    cameraMode === "cutscene_knock" || cameraMode === "cutscene_hallway";

  const t = useCallback(
    (text: string): string =>
      text.replace(/\{\{NAME\}\}/g, game.playerName || "tú"),
    [game.playerName]
  );

  const showNotice = useCallback((message: string, durationMs = 4200) => {
    setNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, durationMs);
  }, []);

  const clearAllTimers = useCallback(() => {
    const refs = [
      rewindTimerRef,
      noticeTimerRef,
      diaryKnockTimerRef,
      autoKnockTimerRef,
      mirrorTimerRef,
      cutsceneVoiceTimerRef,
      shakeResetTimerRef,
    ];
    for (const ref of refs) {
      if (ref.current !== null) {
        window.clearTimeout(ref.current);
        ref.current = null;
      }
    }
  }, []);

  const stopVoice = useCallback(() => {
    audioEngine.stopVoice();
    setPlayingClipId(null);
  }, []);

  const playClip = useCallback(
    (clipId: string) => {
      audioEngine.stopVoice();
      if (audioEngine.isMuted()) {
        setPlayingClipId(null);
        return;
      }
      const clip = clipMap.get(clipId);
      const fxProfile: FxProfile = clip?.fxProfile ?? "clean_phone";
      setPlayingClipId(clipId);
      audioEngine.playVoice(clipId, fxProfile, () => {
        setPlayingClipId((current) => (current === clipId ? null : current));
      });
    },
    [clipMap]
  );

  const toggleVoiceClip = useCallback(
    (clipId: string) => {
      audioEngine.playTap();
      if (playingClipId === clipId) {
        stopVoice();
      } else {
        playClip(clipId);
      }
    },
    [playClip, playingClipId, stopVoice]
  );

  // Cinemática #1: Golpes en la puerta (secuestro de cámara)
  const triggerKnockCutscene = useCallback(() => {
    if (diaryKnockTimerRef.current !== null) {
      window.clearTimeout(diaryKnockTimerRef.current);
      diaryKnockTimerRef.current = null;
    }
    if (autoKnockTimerRef.current !== null) {
      window.clearTimeout(autoKnockTimerRef.current);
      autoKnockTimerRef.current = null;
    }
    if (cutsceneVoiceTimerRef.current !== null) {
      window.clearTimeout(cutsceneVoiceTimerRef.current);
      cutsceneVoiceTimerRef.current = null;
    }

    stopVoice();
    audioEngine.stopRing();
    setSelectedGallery(null);
    setDiaryOpen(false);
    setMenuOpen(false);
    setHoveredId(null);
    setLookTarget(null);
    setCameraMode("cutscene_knock");
    setDoorAngle(0.06);
    setShakeIntensity(0.08);
    setTension((prev) => Math.max(prev, 0.68));

    audioEngine.playDoorKnock(3);

    const voiceId = clipMap.has("aud_09_parasite_peephole")
      ? "aud_09_parasite_peephole"
      : clipMap.has("aud_01_intro_note")
        ? "aud_01_intro_note"
        : story.audioClips[0]?.id ?? null;

    if (voiceId) {
      cutsceneVoiceTimerRef.current = window.setTimeout(() => {
        playClip(voiceId);
        cutsceneVoiceTimerRef.current = null;
      }, 450);
    }
  }, [clipMap, playClip, stopVoice]);

  // Cinemática #2: Puerta abierta + silueta en el pasillo (secuestro de cámara)
  const triggerHallwayCutscene = useCallback(() => {
    if (cutsceneVoiceTimerRef.current !== null) {
      window.clearTimeout(cutsceneVoiceTimerRef.current);
      cutsceneVoiceTimerRef.current = null;
    }

    stopVoice();
    audioEngine.stopRing();
    setSelectedGallery(null);
    setDiaryOpen(false);
    setMenuOpen(false);
    setHoveredId(null);
    setLookTarget(null);
    setCameraMode("cutscene_hallway");
    setLightsFlicker(true);
    setCeilingOn(false);
    setDoorAngle(0.58);
    setShowSilhouette(true);
    setTension(0.95);
    setShakeIntensity(0.11);

    audioEngine.playDoorCreak();
    audioEngine.playHeartbeat();
    audioEngine.haptic([120, 70, 160, 70, 220]);

    const voiceId = clipMap.has("aud_11_parasite_sync")
      ? "aud_11_parasite_sync"
      : story.audioClips.find((c) => c.speaker === "parasite")?.id ?? null;

    if (voiceId) {
      cutsceneVoiceTimerRef.current = window.setTimeout(() => {
        playClip(voiceId);
        cutsceneVoiceTimerRef.current = null;
      }, 380);
    }
  }, [clipMap, playClip, stopVoice]);

  const navigateToNode = useCallback(
    (nextId: string, choice?: StoryChoice) => {
      const nextNode = nodeMap.get(nextId);
      if (!nextNode) return;
      stopVoice();
      audioEngine.stopRing();
      setSelectedGallery(null);
      setRemainingMs(null);
      setVisibleMsgCount(0);
      lastTriggeredNodeRef.current = null;
      setGame((prev) => {
        const nextFlags = choice?.setFlag
          ? { ...prev.flags, [choice.setFlag]: true }
          : prev.flags;
        const deltaBat = (choice?.batteryDelta ?? 0) + nextNode.batteryDelta;
        return {
          ...prev,
          currentNodeId: nextNode.id,
          battery: clampBattery(prev.battery + deltaBat),
          trust: prev.trust + (choice?.trustDelta ?? 0),
          deaths: nextNode.appMode === "death" ? prev.deaths + 1 : prev.deaths,
          flags: nextFlags,
          history: [...prev.history, nextNode.id],
        };
      });
    },
    [nodeMap, stopVoice]
  );

  // Real clock refresh
  useEffect(() => {
    const id = window.setInterval(() => setRealTime(getClockTime()), 15000);
    return () => window.clearInterval(id);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearAllTimers();
      stopVoice();
      audioEngine.stopRing();
    };
  }, [clearAllTimers, stopVoice]);

  // Organic Unhinged-style hijack when player enters 3rd unique story node for the first time
  useEffect(() => {
    if (!game.started || !phoneOpen || isRewinding) return;
    if (knockDone || autoKnockScheduledRef.current) return;
    const uniqueNodesVisited = new Set(game.history).size;
    if (uniqueNodesVisited >= 3 && currentNode.appMode !== "death") {
      autoKnockScheduledRef.current = true;
      autoKnockTimerRef.current = window.setTimeout(() => {
        autoKnockTimerRef.current = null;
        if (!knockDoneRef.current) {
          triggerKnockCutscene();
        }
      }, 1100);
      return () => {
        if (autoKnockTimerRef.current !== null) {
          window.clearTimeout(autoKnockTimerRef.current);
          autoKnockTimerRef.current = null;
        }
      };
    }
  }, [
    currentNode.appMode,
    game.history,
    game.started,
    isRewinding,
    knockDone,
    phoneOpen,
    triggerKnockCutscene,
  ]);

  // Trigger audio / checkpoint when viewing a node inside the phone
  useEffect(() => {
    if (!game.started || !phoneOpen || isRewinding) return;

    if (currentNode.appMode !== "death" && currentNode.checkpointId) {
      setLastCheckpointId(
        nodeMap.has(currentNode.checkpointId)
          ? currentNode.checkpointId
          : currentNode.id
      );
    }

    if (lastTriggeredNodeRef.current === currentNode.id) {
      if (currentNode.appMode === "call" && !currentNode.audioClipId) {
        audioEngine.playRing();
      }
      return;
    }

    lastTriggeredNodeRef.current = currentNode.id;
    stopVoice();
    audioEngine.stopRing();
    setVisibleMsgCount(0);

    if (currentNode.appMode === "lock") {
      audioEngine.playNotify();
      audioEngine.haptic(40);
    } else if (currentNode.appMode === "call") {
      if (currentNode.audioClipId) {
        playClip(currentNode.audioClipId);
      } else {
        audioEngine.playRing();
        audioEngine.haptic([240, 140, 240]);
      }
    } else if (currentNode.appMode === "death") {
      audioEngine.playDeathGlitch();
      audioEngine.haptic([120, 60, 200, 60, 280]);
      setTension(0.92);
    } else if (currentNode.audioClipId) {
      playClip(currentNode.audioClipId);
    }
  }, [
    currentNode,
    game.started,
    isRewinding,
    nodeMap,
    phoneOpen,
    playClip,
    stopVoice,
  ]);

  // Progressive chat message delivery
  useEffect(() => {
    if (
      !game.started ||
      !phoneOpen ||
      isRewinding ||
      currentNode.appMode !== "chat"
    ) {
      return;
    }
    if (visibleMsgCount >= currentNode.messages.length) return;
    const nextMsg = currentNode.messages[visibleMsgCount];
    const delay = Math.max(120, nextMsg.delayMs);
    const timer = window.setTimeout(() => {
      setVisibleMsgCount((prev) => prev + 1);
      if (nextMsg.from !== "you") {
        audioEngine.playNotify();
        audioEngine.haptic(25);
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [currentNode, game.started, isRewinding, phoneOpen, visibleMsgCount]);

  useEffect(() => {
    if (phoneOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [visibleMsgCount, currentNode.id, phoneOpen]);

  const chatReady =
    currentNode.appMode !== "chat" ||
    visibleMsgCount >= currentNode.messages.length;

  // Countdown timer (only active while holding phone)
  useEffect(() => {
    if (
      !game.started ||
      !phoneOpen ||
      isRewinding ||
      !chatReady ||
      currentNode.countdownSeconds <= 0 ||
      !currentNode.timeoutNextId
    ) {
      setRemainingMs(null);
      return;
    }

    const timeoutTarget = currentNode.timeoutNextId;
    const totalMs = currentNode.countdownSeconds * 1000;
    const startAt = Date.now();
    setRemainingMs(totalMs);
    lastTickSecRef.current = currentNode.countdownSeconds + 1;

    const interval = window.setInterval(() => {
      const left = Math.max(0, totalMs - (Date.now() - startAt));
      setRemainingMs(left);
      const sec = Math.ceil(left / 1000);
      if (sec > 0 && sec <= 3 && sec !== lastTickSecRef.current) {
        lastTickSecRef.current = sec;
        audioEngine.playCountdownTick();
        audioEngine.haptic(45);
      }
      if (left <= 0) {
        window.clearInterval(interval);
        navigateToNode(timeoutTarget);
      }
    }, 100);

    return () => window.clearInterval(interval);
  }, [chatReady, currentNode, game.started, isRewinding, navigateToNode, phoneOpen]);

  const handleClosePhone = useCallback(() => {
    if (isRewinding || currentNode.appMode === "death") return;
    audioEngine.playTap();
    stopVoice();
    audioEngine.stopRing();
    setSelectedGallery(null);
    setCameraMode("free");
  }, [stopVoice]);

  const handleCloseDiary = useCallback(() => {
    audioEngine.playPageTurn();
    setDiaryOpen(false);
    if (!diaryRead) {
      setDiaryRead(true);
      if (!knockDoneRef.current) {
        diaryKnockTimerRef.current = window.setTimeout(() => {
          diaryKnockTimerRef.current = null;
          if (!knockDoneRef.current) {
            triggerKnockCutscene();
          }
        }, 1200);
      }
    }
  }, [diaryRead, triggerKnockCutscene]);

  // ESC keyboard shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (selectedGallery) {
        setSelectedGallery(null);
      } else if (diaryOpen) {
        handleCloseDiary();
      } else if (cameraMode === "phone") {
        handleClosePhone();
      } else if (menuOpen) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    cameraMode,
    diaryOpen,
    handleCloseDiary,
    handleClosePhone,
    menuOpen,
    selectedGallery,
  ]);

  // Wake up from Title screen
  const handleWakeUp = (e: FormEvent) => {
    e.preventDefault();
    audioEngine.unlock();
    audioEngine.playTap();
    audioEngine.haptic(25);

    for (const clip of story.audioClips) {
      audioEngine.preloadClip(clip.id);
    }

    const cleanName = nameInput.trim() || "tú";
    setLastCheckpointId(story.startNodeId);
    lastTriggeredNodeRef.current = null;
    setGame({
      ...createInitialState(game.muted),
      playerName: cleanName,
      started: true,
    });
    setCameraMode("waking");
  };

  // CameraDirector callbacks
  const handleLookTargetHandled = useCallback(() => {
    setLookTarget(null);
  }, []);

  const handleCutsceneEnd = useCallback(
    (endedMode: CameraMode) => {
      if (endedMode === "waking") {
        setCameraMode("free");
        setPhoneBuzzing(true);
        audioEngine.playNotify();
        audioEngine.haptic(40);
        showNotice("Tu móvil está vibrando en la mesilla", 5000);
      } else if (endedMode === "cutscene_knock") {
        setCameraMode("free");
        setShakeIntensity(0);
        setKnockDone(true);
        setTension(0.38);
        setPhoneBuzzing(true);
        showNotice("Tres golpes secos desde el pasillo.", 4200);
      } else if (endedMode === "cutscene_hallway") {
        setCameraMode("free");
        setDoorAngle(0.22);
        setLightsFlicker(false);
        setShakeIntensity(0);
        setHallwayDone(true);
        setTension(0.55);
        setPhoneBuzzing(true);
        audioEngine.playNotify();
        audioEngine.haptic(35);
        showNotice("Mira el móvil ahora.", 5200);
      }
    },
    [showNotice]
  );

  // Physical interaction with 3D objects in the bedroom
  const handleInteract = useCallback(
    (id: InteractableId) => {
      if (cameraMode !== "free" || diaryOpen) return;

      switch (id) {
        case "phone": {
          audioEngine.playTap();
          audioEngine.haptic(20);
          setHoveredId(null);
          setLookTarget(null);
          setMenuOpen(false);
          setPhoneBuzzing(false);
          setCameraMode("phone");
          break;
        }
        case "lamp": {
          audioEngine.playSwitchClick();
          audioEngine.haptic(15);
          setLampOn((prev) => {
            const next = !prev;
            showNotice(
              next
                ? "Enciendes la lámpara de la mesilla."
                : "Apagas la lámpara. La sombra se acerca.",
              2600
            );
            return next;
          });
          break;
        }
        case "switch": {
          audioEngine.playSwitchClick();
          audioEngine.haptic(15);
          setCeilingOn((prev) => {
            const next = !prev;
            showNotice(
              next
                ? "La luz del techo zumba con un leve parpadeo."
                : "Apagas la luz del techo.",
              2600
            );
            return next;
          });
          break;
        }
        case "blinds": {
          audioEngine.playTap();
          audioEngine.haptic(15);
          setBlindsOpen((prev) => {
            const next = !prev;
            showNotice(
              next
                ? "Subes la persiana. Madrid duerme en silencio bajo la niebla."
                : "Bajas la persiana.",
              3200
            );
            return next;
          });
          break;
        }
        case "book": {
          audioEngine.playPageTurn();
          audioEngine.haptic(15);
          setHoveredId(null);
          setMenuOpen(false);
          setDiaryOpen(true);
          break;
        }
        case "wardrobe": {
          audioEngine.playDoorCreak();
          audioEngine.haptic(20);
          setWardrobeOpen((prev) => {
            const next = !prev;
            showNotice(
              next
                ? "El armario cruje. Solo abrigos... y aire frío."
                : "Cierras el armario.",
              3200
            );
            return next;
          });
          break;
        }
        case "door": {
          if (!knockDoneRef.current) {
            triggerKnockCutscene();
          } else if (!hallwayDoneRef.current) {
            triggerHallwayCutscene();
          } else {
            audioEngine.playDoorKnock(1);
            setShakeIntensity(0.035);
            if (shakeResetTimerRef.current !== null) {
              window.clearTimeout(shakeResetTimerRef.current);
            }
            shakeResetTimerRef.current = window.setTimeout(() => {
              setShakeIntensity(0);
              shakeResetTimerRef.current = null;
            }, 420);
            showNotice("El pestillo tiembla desde el otro lado.", 3800);
          }
          break;
        }
        case "mirror": {
          audioEngine.playHeartbeat();
          audioEngine.haptic([55, 90, 55]);
          setTension((prev) => Math.max(prev, 0.7));
          if (mirrorTimerRef.current !== null) {
            window.clearTimeout(mirrorTimerRef.current);
          }
          mirrorTimerRef.current = window.setTimeout(() => {
            setTension((prev) => (prev > 0.45 ? 0.32 : prev));
            mirrorTimerRef.current = null;
          }, 2800);
          showNotice("No te quedes mirándolo.", 3600);
          break;
        }
      }
    },
    [
      cameraMode,
      diaryOpen,
      showNotice,
      triggerHallwayCutscene,
      triggerKnockCutscene,
    ]
  );

  const handleHover = useCallback(
    (id: InteractableId | null) => {
      if (cameraMode !== "free" || diaryOpen) {
        setHoveredId(null);
        return;
      }
      setHoveredId(id);
    },
    [cameraMode, diaryOpen]
  );

  const toggleMute = () => {
    const nextMuted = !game.muted;
    audioEngine.setMuted(nextMuted);
    if (nextMuted) {
      stopVoice();
      audioEngine.stopRing();
    } else {
      audioEngine.playTap();
    }
    setGame((prev) => ({ ...prev, muted: nextMuted }));
  };

  const handleChoice = (choice: StoryChoice) => {
    audioEngine.playTap();
    audioEngine.haptic(choice.danger ? [35, 30, 50] : 18);
    navigateToNode(choice.nextId, choice);
  };

  const handleOpenGallery = (item: GalleryItem) => {
    audioEngine.playTap();
    audioEngine.haptic(15);
    setSelectedGallery(item);
    setGame((prev) =>
      prev.inspectedClues.includes(item.clueId)
        ? prev
        : { ...prev, inspectedClues: [...prev.inspectedClues, item.clueId] }
    );
  };

  const handleRewind = () => {
    if (isRewinding) return;
    stopVoice();
    audioEngine.stopRing();
    audioEngine.playRewind();
    audioEngine.haptic([60, 40, 60, 40, 120]);
    setIsRewinding(true);

    const targetId =
      currentNode.checkpointId && nodeMap.has(currentNode.checkpointId)
        ? currentNode.checkpointId
        : lastCheckpointId;

    rewindTimerRef.current = window.setTimeout(() => {
      rewindTimerRef.current = null;
      setIsRewinding(false);
      lastTriggeredNodeRef.current = null;
      setTension(0.35);
      setGame((prev) => ({
        ...prev,
        currentNodeId: nodeMap.has(targetId) ? targetId : story.startNodeId,
        battery: Math.max(prev.battery, 24),
        history: [...prev.history, targetId],
      }));
    }, 900);
  };

  const handleRestart = () => {
    audioEngine.playTap();
    clearAllTimers();
    stopVoice();
    audioEngine.stopRing();
    setSelectedGallery(null);
    setRemainingMs(null);
    setVisibleMsgCount(0);
    setIsRewinding(false);
    setLastCheckpointId(story.startNodeId);
    lastTriggeredNodeRef.current = null;
    autoKnockScheduledRef.current = false;

    setCameraMode("title");
    setLookTarget(null);
    setHoveredId(null);
    setLampOn(true);
    setCeilingOn(false);
    setBlindsOpen(false);
    setDoorAngle(0);
    setWardrobeOpen(false);
    setPhoneBuzzing(false);
    setShowSilhouette(false);
    setLightsFlicker(false);
    setTension(0.08);
    setShakeIntensity(0);
    setKnockDone(false);
    setHallwayDone(false);
    setDiaryRead(false);
    setDiaryOpen(false);
    setMenuOpen(false);
    setNotice(null);
    setGame(createInitialState(game.muted));
  };

  const nodeImage = currentNode.imageId
    ? imageMap.get(currentNode.imageId)
    : undefined;
  const nodeSpeaker = currentNode.speakerId
    ? charMap.get(currentNode.speakerId)
    : undefined;
  const nodeClip = currentNode.audioClipId
    ? clipMap.get(currentNode.audioClipId)
    : undefined;
  const countdownPct =
    remainingMs !== null && currentNode.countdownSeconds > 0
      ? Math.max(0, (remainingMs / (currentNode.countdownSeconds * 1000)) * 100)
      : 0;
  const batteryLow = game.battery < 20;

  const fxMode: FxMode = useMemo(() => {
    if (isRewinding) return "rewind";
    if (phoneOpen && currentNode.appMode === "death") return "death";
    if (cameraMode === "cutscene_hallway" || lightsFlicker) return "glitch";
    if (
      cameraMode === "cutscene_knock" ||
      tension >= 0.45 ||
      (phoneOpen &&
        (remainingMs !== null ||
          currentNode.appMode === "call" ||
          currentNode.appMode === "camera" ||
          currentNode.appMode === "video"))
    ) {
      return "tension";
    }
    return "normal";
  }, [
    cameraMode,
    currentNode.appMode,
    isRewinding,
    lightsFlicker,
    phoneOpen,
    remainingMs,
    tension,
  ]);

  const renderCountdown = () => {
    if (remainingMs === null || currentNode.countdownSeconds <= 0) return null;
    const secLeft = Math.ceil(remainingMs / 1000);
    return (
      <div className="countdown-wrap" role="timer" aria-live="polite">
        <div className="countdown-meta">
          <AlertTriangle size={14} />
          <span>Responde antes de que sea tarde</span>
          <strong>{secLeft}s</strong>
        </div>
        <div className="countdown-bar">
          <div
            className="countdown-fill"
            style={{ width: `${countdownPct}%` }}
          />
        </div>
      </div>
    );
  };

  const renderChoices = (choices: StoryChoice[]) => {
    if (choices.length === 0) return null;
    return (
      <div className="choices-stack">
        {choices.map((choice) => (
          <button
            key={choice.id}
            type="button"
            className={`choice-btn${choice.danger ? " is-danger" : ""}`}
            onClick={() => handleChoice(choice)}
          >
            <span className="choice-text">
              <span className="choice-label">{t(choice.label)}</span>
              {choice.sublabel && (
                <span className="choice-sublabel">{t(choice.sublabel)}</span>
              )}
            </span>
            <ChevronRight size={16} className="choice-arrow" />
          </button>
        ))}
      </div>
    );
  };

  const renderAudioChip = (clip: AudioClip) => {
    const isPlaying = playingClipId === clip.id;
    return (
      <button
        type="button"
        className={`audio-note-btn${isPlaying ? " is-playing" : ""}`}
        onClick={() => toggleVoiceClip(clip.id)}
      >
        {isPlaying ? <Pause size={15} /> : <Play size={15} />}
        <VoiceWave active={isPlaying} />
        <span className="audio-note-label">
          {isPlaying ? "Reproduciendo audio" : "Escuchar nota de voz"}
        </span>
      </button>
    );
  };

  const renderPhoneContent = () => {
    switch (currentNode.appMode) {
      case "lock":
        return (
          <div className="lock-screen">
            <div className="lock-clock">
              <Lock size={16} className="lock-icon" />
              <div className="lock-time">
                {currentNode.headerTime || realTime}
              </div>
              <div className="lock-date">{t(currentNode.subtitle)}</div>
            </div>

            <div className="lock-notification">
              <div className="lock-notif-head">
                <span className="lock-notif-app">03:17</span>
                <span className="lock-notif-time">ahora</span>
              </div>
              <h2 className="lock-notif-title">{t(currentNode.title)}</h2>
              {currentNode.bodyText && (
                <p className="lock-notif-body">{t(currentNode.bodyText)}</p>
              )}
              {nodeImage && (
                <div className="phone-media-card">
                  <img
                    src={getImageSrc(nodeImage)}
                    alt={nodeImage.caption}
                    className="phone-media-img"
                  />
                  <span className="phone-media-caption">
                    {t(nodeImage.caption)}
                  </span>
                </div>
              )}
              {nodeClip && renderAudioChip(nodeClip)}
            </div>

            {renderCountdown()}
            {renderChoices(currentNode.choices)}
          </div>
        );

      case "call": {
        const isVoicePlaying =
          nodeClip !== undefined && playingClipId === nodeClip.id;
        return (
          <div className="call-screen">
            <div className="call-header">
              <div className="call-avatar">
                {nodeClip ? <Phone size={28} /> : <PhoneIncoming size={28} />}
              </div>
              <h2 className="call-name">
                {nodeSpeaker ? t(nodeSpeaker.displayName) : t(currentNode.title)}
              </h2>
              <p className="call-label">
                {nodeSpeaker ? t(nodeSpeaker.phoneLabel) : t(currentNode.subtitle)}
              </p>
              <div className="call-status">
                <VoiceWave active={isVoicePlaying || !nodeClip} />
                <span>
                  {nodeClip
                    ? isVoicePlaying
                      ? "En llamada · 03:17"
                      : "Llamada activa"
                    : "Llamada entrante..."}
                </span>
              </div>
            </div>

            {nodeImage && (
              <div className="phone-media-card">
                <img
                  src={getImageSrc(nodeImage)}
                  alt={nodeImage.caption}
                  className="phone-media-img"
                />
              </div>
            )}

            {currentNode.bodyText && (
              <div className="call-transcript">
                <p>{t(currentNode.bodyText)}</p>
              </div>
            )}

            {nodeClip && renderAudioChip(nodeClip)}
            {renderCountdown()}
            {renderChoices(currentNode.choices)}
          </div>
        );
      }

      case "chat": {
        const visibleMessages = currentNode.messages.slice(0, visibleMsgCount);
        return (
          <div className="chat-screen">
            <div className="chat-header">
              <div className="chat-header-info">
                <h2 className="chat-title">{t(currentNode.title)}</h2>
                <span className="chat-subtitle">{t(currentNode.subtitle)}</span>
              </div>
              <span className="chat-live-dot" aria-hidden="true" />
            </div>

            <div className="chat-messages">
              {currentNode.bodyText && currentNode.messages.length === 0 && (
                <div className="chat-bubble is-system">
                  <p>{t(currentNode.bodyText)}</p>
                </div>
              )}

              {visibleMessages.map((msg: ChatMessage, idx: number) => {
                const senderChar =
                  msg.from !== "you" && msg.from !== "system"
                    ? charMap.get(msg.from)
                    : undefined;
                const msgImg = msg.imageId
                  ? imageMap.get(msg.imageId)
                  : undefined;
                const msgClip = msg.audioClipId
                  ? clipMap.get(msg.audioClipId)
                  : undefined;

                const bubbleClass =
                  msg.from === "you"
                    ? "is-you"
                    : msg.from === "system"
                      ? "is-system"
                      : `is-incoming is-${msg.from}`;

                return (
                  <div
                    key={`${currentNode.id}-msg-${idx}`}
                    className={`chat-bubble ${bubbleClass}`}
                  >
                    {senderChar && (
                      <span className="chat-sender">
                        {senderChar.displayName}
                      </span>
                    )}
                    {msg.text && <p className="chat-text">{t(msg.text)}</p>}
                    {msgImg && (
                      <div className="chat-media">
                        <img
                          src={getImageSrc(msgImg)}
                          alt={msgImg.caption}
                          className="chat-media-img"
                        />
                        <span className="chat-media-caption">
                          {t(msgImg.caption)}
                        </span>
                      </div>
                    )}
                    {msgClip && renderAudioChip(msgClip)}
                    {msg.time && <span className="chat-time">{msg.time}</span>}
                  </div>
                );
              })}

              {!chatReady && (
                <div className="chat-typing" aria-label="Escribiendo">
                  <span />
                  <span />
                  <span />
                </div>
              )}

              <div ref={chatEndRef} />
            </div>

            {chatReady && (
              <div className="chat-footer">
                {nodeClip && renderAudioChip(nodeClip)}
                {renderCountdown()}
                {renderChoices(currentNode.choices)}
              </div>
            )}
          </div>
        );
      }

      case "camera":
        return (
          <div className="camera-screen">
            <div className="camera-hud">
              <span className="camera-rec">
                <Camera size={14} /> LIVE · 03:17
              </span>
              <span className="camera-meta">{t(currentNode.subtitle)}</span>
            </div>

            <div className="camera-viewfinder">
              {nodeImage ? (
                <img
                  src={getImageSrc(nodeImage)}
                  alt={nodeImage.caption}
                  className="camera-feed-img"
                />
              ) : (
                <div className="camera-feed-placeholder">
                  <Camera size={32} />
                  <span>Cámara trasera activa</span>
                </div>
              )}
              <div className="camera-reticle" aria-hidden="true" />
            </div>

            <div className="camera-body">
              <h2>{t(currentNode.title)}</h2>
              {currentNode.bodyText && <p>{t(currentNode.bodyText)}</p>}
              {nodeClip && renderAudioChip(nodeClip)}
            </div>

            {renderCountdown()}
            {renderChoices(currentNode.choices)}
          </div>
        );

      case "gallery":
        return (
          <div className="gallery-screen">
            <div className="gallery-header">
              <div className="gallery-header-title">
                <ImageIcon size={16} />
                <h2>{t(currentNode.title)}</h2>
              </div>
              <span className="gallery-clue-count">
                Pistas: {game.inspectedClues.length}/{story.galleryItems.length}
              </span>
            </div>

            {currentNode.bodyText && (
              <p className="gallery-intro">{t(currentNode.bodyText)}</p>
            )}

            <div className="gallery-grid">
              {story.galleryItems.map((item) => {
                const img = imageMap.get(item.imageId);
                const inspected = game.inspectedClues.includes(item.clueId);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`gallery-card${inspected ? " is-inspected" : ""}`}
                    onClick={() => handleOpenGallery(item)}
                  >
                    {img && (
                      <img
                        src={getImageSrc(img)}
                        alt={t(item.title)}
                        className="gallery-thumb"
                      />
                    )}
                    <div className="gallery-card-meta">
                      <span className="gallery-card-title">{t(item.title)}</span>
                      <span className="gallery-card-time">
                        {item.timestamp}
                      </span>
                    </div>
                    {inspected && (
                      <span className="gallery-badge">EXIF leído</span>
                    )}
                  </button>
                );
              })}
            </div>

            {nodeClip && renderAudioChip(nodeClip)}
            {renderCountdown()}
            {renderChoices(currentNode.choices)}
          </div>
        );

      case "video":
        return (
          <div className="video-screen">
            <div className="video-header">
              <Video size={15} />
              <span>{t(currentNode.title)}</span>
              <span className="video-sub">{t(currentNode.subtitle)}</span>
            </div>

            <div className="video-player-frame">
              {nodeImage ? (
                <img
                  src={getImageSrc(nodeImage)}
                  alt={nodeImage.caption}
                  className="video-still"
                />
              ) : (
                <div className="video-placeholder">
                  <Video size={32} />
                </div>
              )}
              <div className="video-scanlines" aria-hidden="true" />
              {nodeClip && (
                <button
                  type="button"
                  className="video-play-overlay"
                  onClick={() => toggleVoiceClip(nodeClip.id)}
                  aria-label="Reproducir audio del vídeo"
                >
                  {playingClipId === nodeClip.id ? (
                    <Pause size={26} />
                  ) : (
                    <Play size={26} />
                  )}
                </button>
              )}
            </div>

            {currentNode.bodyText && (
              <p className="video-caption">{t(currentNode.bodyText)}</p>
            )}
            {nodeClip && renderAudioChip(nodeClip)}
            {renderCountdown()}
            {renderChoices(currentNode.choices)}
          </div>
        );

      case "death":
        return (
          <div className="death-screen">
            <div className="death-badge">
              <AlertTriangle size={20} />
              <span>SEÑAL PERDIDA · MUERTE #{game.deaths}</span>
            </div>
            <h2 className="death-title">{t(currentNode.title)}</h2>
            {currentNode.subtitle && (
              <p className="death-subtitle">{t(currentNode.subtitle)}</p>
            )}
            {nodeImage && (
              <div className="phone-media-card is-death">
                <img
                  src={getImageSrc(nodeImage)}
                  alt={nodeImage.caption}
                  className="phone-media-img"
                />
              </div>
            )}
            {currentNode.bodyText && (
              <p className="death-body">{t(currentNode.bodyText)}</p>
            )}

            <button
              type="button"
              className="choice-btn is-danger rewind-btn"
              onClick={handleRewind}
              disabled={isRewinding}
            >
              <span className="choice-text">
                <span className="choice-label">Rebobinar cinta VHS</span>
                <span className="choice-sublabel">
                  Volver al último punto seguro antes de las 03:17
                </span>
              </span>
              <RotateCcw size={18} />
            </button>

            {renderChoices(currentNode.choices)}
          </div>
        );

      case "cliffhanger":
        return (
          <div className="cliffhanger-screen">
            <span className="cliffhanger-kicker">FIN DEL ACTO I</span>
            <h2 className="cliffhanger-title">{t(currentNode.title)}</h2>
            {currentNode.subtitle && (
              <p className="cliffhanger-subtitle">{t(currentNode.subtitle)}</p>
            )}
            {nodeImage && (
              <div className="phone-media-card">
                <img
                  src={getImageSrc(nodeImage)}
                  alt={nodeImage.caption}
                  className="phone-media-img"
                />
              </div>
            )}
            {currentNode.bodyText && (
              <p className="cliffhanger-body">{t(currentNode.bodyText)}</p>
            )}

            <div className="cliffhanger-stats">
              <div>
                <span>Confianza</span>
                <strong>{game.trust}</strong>
              </div>
              <div>
                <span>Batería</span>
                <strong>{game.battery}%</strong>
              </div>
              <div>
                <span>Pistas EXIF</span>
                <strong>
                  {game.inspectedClues.length}/{story.galleryItems.length}
                </strong>
              </div>
              <div>
                <span>Muertes</span>
                <strong>{game.deaths}</strong>
              </div>
            </div>

            {renderChoices(currentNode.choices)}

            <button
              type="button"
              className="choice-btn"
              onClick={handleRestart}
            >
              <span className="choice-text">
                <span className="choice-label">Despertar de nuevo</span>
                <span className="choice-sublabel">
                  Reiniciar experiencia completa en el dormitorio
                </span>
              </span>
              <RefreshCw size={16} />
            </button>
          </div>
        );
    }
  };

  const selectedGalleryImage = selectedGallery
    ? imageMap.get(selectedGallery.imageId)
    : undefined;

  return (
    <div className="pov-root">
      {/* 3D Bedroom Canvas ALWAYS alive fullscreen */}
      <div
        className="pov-canvas-wrap"
        style={{ position: "fixed", inset: 0 }}
      >
        <Canvas
          shadows="percentage"
          dpr={[1, 2]}
          camera={{ fov: 56, near: 0.08, far: 45 }}
          gl={{
            antialias: true,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.08,
            powerPreference: "high-performance",
          }}
        >
          <BedroomScene
            cameraMode={cameraMode}
            lookTarget={lookTarget}
            onLookTargetHandled={handleLookTargetHandled}
            onCutsceneEnd={handleCutsceneEnd}
            onInteract={handleInteract}
            onHover={handleHover}
            lampOn={lampOn}
            ceilingOn={ceilingOn}
            blindsOpen={blindsOpen}
            doorAngle={doorAngle}
            wardrobeOpen={wardrobeOpen}
            phoneBuzzing={phoneBuzzing}
            showSilhouette={showSilhouette}
            lightsFlicker={lightsFlicker}
            tension={tension}
            shakeIntensity={shakeIntensity}
          />
        </Canvas>
      </div>

      {/* Post-FX overlay */}
      <CanvasFx mode={fxMode} />

      {/* Eyelid wake-up fade-in (1.8s CSS transition) */}
      {cameraMode === "waking" && (
        <div className="pov-eyelids" aria-hidden="true">
          <div className="pov-eyelid-top" />
          <div className="pov-eyelid-bottom" />
        </div>
      )}

      {/* Title screen floating over the 3D bedroom */}
      {cameraMode === "title" && (
        <div className="pov-title-overlay">
          <form className="pov-title-card" onSubmit={handleWakeUp}>
            <span className="pov-title-kicker">Dormitorio · Madrid</span>
            <h1 className="pov-title-clock">03:17</h1>
            <p className="pov-title-desc">
              Te has despertado antes de la alarma. Algo vibra en la mesilla y
              el pasillo no está vacío.
            </p>
            <label className="pov-name-field">
              <span>Tu nombre de pila</span>
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="tú"
                maxLength={24}
                autoComplete="given-name"
              />
            </label>
            <button type="submit" className="pov-wake-btn">
              <span>Despertar</span>
              <ChevronRight size={18} />
            </button>
          </form>
        </div>
      )}

      {/* Top-right persistent audio & cutscene test menu */}
      {cameraMode !== "title" && (
        <div className="pov-top-controls">
          <button
            type="button"
            className="pov-icon-btn"
            onClick={toggleMute}
            aria-label={game.muted ? "Activar sonido" : "Silenciar sonido"}
            title={game.muted ? "Activar sonido" : "Silenciar"}
          >
            {game.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>

          <div className="pov-menu-wrap">
            <button
              type="button"
              className="pov-icon-btn"
              onClick={() => {
                audioEngine.playTap();
                setMenuOpen((prev) => !prev);
              }}
              aria-label="Menú de escenas"
              aria-expanded={menuOpen}
              title="Escenas y reinicio"
            >
              <MoreVertical size={18} />
            </button>

            {menuOpen && (
              <div className="pov-menu-dropdown" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className="pov-menu-item"
                  onClick={triggerKnockCutscene}
                >
                  Golpes puerta
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="pov-menu-item"
                  onClick={triggerHallwayCutscene}
                >
                  Silueta pasillo
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="pov-menu-item is-danger"
                  onClick={handleRestart}
                >
                  Reiniciar
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Camera hijack badge */}
      {isHijacked && (
        <div className="pov-hijack-badge" role="status" aria-live="assertive">
          <span className="pov-hijack-dot" aria-hidden="true" />
          <span>SIN CONTROL</span>
        </div>
      )}

      {/* Subtle top narrative notice */}
      {notice && cameraMode !== "title" && (
        <div className="pov-notice" role="status" aria-live="polite">
          {notice}
        </div>
      )}

      {/* Minimalist POV HUD in free exploration mode */}
      {cameraMode === "free" && !diaryOpen && (
        <>
          <div
            className={`pov-crosshair${hoveredId ? " is-active" : ""}`}
            aria-hidden="true"
          >
            <span className="pov-crosshair-dot" />
            {hoveredId && (
              <span className="pov-hover-label">
                {INTERACTABLE_LABELS[hoveredId]}
              </span>
            )}
          </div>

          <div className="pov-quick-bar" aria-label="Mirar habitación">
            {LOOK_CHIPS.map((chip) => (
              <button
                key={chip.target}
                type="button"
                className="pov-chip"
                onClick={() => {
                  audioEngine.playTap();
                  setLookTarget(chip.target);
                }}
              >
                {chip.label}
              </button>
            ))}

            <button
              type="button"
              className={`pov-chip is-phone${phoneBuzzing ? " is-buzzing" : ""}`}
              onClick={() => handleInteract("phone")}
            >
              <Phone size={14} />
              <span>Móvil</span>
              {phoneBuzzing && (
                <span className="pov-buzz-dot" aria-hidden="true" />
              )}
            </button>
          </div>
        </>
      )}

      {/* Diegetic handwritten diary overlay */}
      {diaryOpen && (
        <div
          className="pov-diary-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Diario manuscrito"
          onClick={handleCloseDiary}
        >
          <div
            className="pov-diary-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pov-diary-head">
              <div className="pov-diary-title">
                <BookOpen size={16} />
                <span>Diario · 14 de noviembre</span>
              </div>
              <button
                type="button"
                className="pov-diary-close"
                onClick={handleCloseDiary}
                aria-label="Cerrar diario"
              >
                <X size={18} />
              </button>
            </div>

            <div className="pov-diary-body">
              <p className="pov-diary-time">03:17 otra vez.</p>
              <p>
                {t(
                  "Si lees esto, {{NAME}}, no abras el pestillo aunque reconozcas la voz al otro lado del pasillo."
                )}
              </p>
              <p>
                Lleva tres noches imitando el tono exacto de mis audios. Primero
                llama tres veces. Luego prueba el picaporte cuando cree que
                miras la pantalla.
              </p>
              <p className="pov-diary-sign">
                No mires el espejo demasiado tiempo. Revisa los metadatos EXIF
                del móvil.
              </p>
            </div>

            <button
              type="button"
              className="pov-diary-done"
              onClick={handleCloseDiary}
            >
              Dejar diario en la mesilla
            </button>
          </div>
        </div>
      )}

      {/* Diegetic Phone UI (zoomed into phone) */}
      {phoneOpen && (
        <div className="phone-overlay pov-phone-overlay">
          <div className="pov-phone-toolbar">
            <button
              type="button"
              className="pov-look-room-btn"
              onClick={handleClosePhone}
            >
              <Eye size={16} />
              <span>Mirar habitación</span>
              <kbd>ESC</kbd>
            </button>
          </div>

          <div
            className={`phone-frame${isRewinding ? " is-rewinding" : ""}`}
            role="region"
            aria-label="Teléfono móvil"
          >
            <header className="phone-status-bar">
              <span className="status-time">
                {currentNode.headerTime || realTime}
              </span>
              <div className="status-icons">
                <Wifi size={14} />
                <span
                  className={`status-battery${batteryLow ? " is-low" : ""}`}
                >
                  {batteryLow ? (
                    <BatteryWarning size={15} />
                  ) : (
                    <Battery size={15} />
                  )}
                  <span>{game.battery}%</span>
                </span>
              </div>
            </header>

            <main className="phone-viewport">{renderPhoneContent()}</main>

            {isRewinding && (
              <div className="vhs-rewind-overlay" aria-live="assertive">
                <RotateCcw size={28} />
                <span>REWIND ◀◀ 03:17</span>
              </div>
            )}
          </div>

          {/* EXIF Gallery Modal */}
          {selectedGallery && (
            <div
              className="exif-modal"
              role="dialog"
              aria-modal="true"
              aria-label={`Metadatos EXIF de ${t(selectedGallery.title)}`}
              onClick={() => setSelectedGallery(null)}
            >
              <div
                className="exif-modal-card"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="exif-modal-head">
                  <h3>{t(selectedGallery.title)}</h3>
                  <button
                    type="button"
                    className="exif-close-btn"
                    onClick={() => setSelectedGallery(null)}
                    aria-label="Cerrar EXIF"
                  >
                    <X size={18} />
                  </button>
                </div>

                {selectedGalleryImage && (
                  <img
                    src={getImageSrc(selectedGalleryImage)}
                    alt={t(selectedGallery.title)}
                    className="exif-full-img"
                  />
                )}

                <div className="exif-details">
                  <div className="exif-row">
                    <Clock size={14} />
                    <span>
                      {selectedGalleryImage?.exif.time ??
                        selectedGallery.timestamp}
                    </span>
                  </div>
                  <div className="exif-row">
                    <MapPin size={14} />
                    <span>
                      {selectedGalleryImage?.exif.location ??
                        selectedGallery.location}
                    </span>
                  </div>
                  {selectedGalleryImage?.exif.device && (
                    <div className="exif-row">
                      <Camera size={14} />
                      <span>{selectedGalleryImage.exif.device}</span>
                    </div>
                  )}
                  {selectedGalleryImage?.exif.note && (
                    <p className="exif-note">
                      {t(selectedGalleryImage.exif.note)}
                    </p>
                  )}
                  <div className="exif-clue">
                    <Info size={14} />
                    <span>{t(selectedGallery.clueHint)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default App;
