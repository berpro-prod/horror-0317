import { useState, useEffect, useMemo, useCallback, useRef, type FormEvent } from "react";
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
} from "lucide-react";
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
} from "./types";
import { audioEngine } from "./game/audioEngine";
import { CanvasFx } from "./components/CanvasFx";

const story = storyData as StoryData;

const getClockTime = (): string =>
  new Date().toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });

const getImageSrc = (img: StoryImage): string => {
  if (img.filename.startsWith("/") || img.filename.startsWith("http")) return img.filename;
  if (img.filename.startsWith("images/")) return `/${img.filename}`;
  return `${import.meta.env.BASE_URL}images/${img.filename}`;
};

const clampBattery = (value: number): number => Math.max(0, Math.min(100, value));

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
    <span className={`voice-wave${active ? " is-playing" : ""}`} aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
      <span />
    </span>
  );
}

export function App() {
  const [game, setGame] = useState<GameState>(() => createInitialState(audioEngine.isMuted()));
  const [nameInput, setNameInput] = useState("");
  const [realTime, setRealTime] = useState(getClockTime);
  const [lastCheckpointId, setLastCheckpointId] = useState<string>(story.startNodeId);
  const [visibleMsgCount, setVisibleMsgCount] = useState(0);
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const [selectedGallery, setSelectedGallery] = useState<GalleryItem | null>(null);
  const [isRewinding, setIsRewinding] = useState(false);
  const [playingClipId, setPlayingClipId] = useState<string | null>(null);

  const audioCacheRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const lastTickSecRef = useRef<number | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const rewindTimerRef = useRef<number | null>(null);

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
    nodeMap.get(game.currentNodeId) ?? nodeMap.get(story.startNodeId) ?? story.nodes[0];

  const t = useCallback(
    (text: string): string => text.replace(/\{\{NAME\}\}/g, game.playerName || "tú"),
    [game.playerName]
  );

  const stopLocalVoice = useCallback(() => {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current.currentTime = 0;
      activeAudioRef.current = null;
    }
    audioEngine.stopVoice();
    setPlayingClipId(null);
  }, []);

  const playClip = useCallback(
    (clipId: string) => {
      stopLocalVoice();
      if (game.muted) return;
      let audio = audioCacheRef.current.get(clipId);
      if (!audio) {
        audio = new Audio(`${import.meta.env.BASE_URL}audio/${clipId}.mp3`);
        audio.preload = "auto";
        audioCacheRef.current.set(clipId, audio);
      }
      audio.currentTime = 0;
      audio.onended = () => setPlayingClipId(null);
      audio.onerror = () => setPlayingClipId(null);
      activeAudioRef.current = audio;
      setPlayingClipId(clipId);
      void audio.play().catch(() => setPlayingClipId(null));
    },
    [game.muted, stopLocalVoice]
  );

  const navigateToNode = useCallback(
    (nextId: string, choice?: StoryChoice) => {
      const nextNode = nodeMap.get(nextId);
      if (!nextNode) return;
      stopLocalVoice();
      audioEngine.stopRing();
      setSelectedGallery(null);
      setRemainingMs(null);
      setVisibleMsgCount(0);
      setGame((prev) => {
        const nextFlags = choice?.setFlag ? { ...prev.flags, [choice.setFlag]: true } : prev.flags;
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
    [nodeMap, stopLocalVoice]
  );

  useEffect(() => {
    const id = window.setInterval(() => setRealTime(getClockTime()), 15000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    return () => {
      if (rewindTimerRef.current !== null) window.clearTimeout(rewindTimerRef.current);
      stopLocalVoice();
      audioEngine.stopRing();
    };
  }, [stopLocalVoice]);

  useEffect(() => {
    if (!game.started || isRewinding) return;
    if (currentNode.appMode !== "death" && currentNode.checkpointId) {
      setLastCheckpointId(
        nodeMap.has(currentNode.checkpointId) ? currentNode.checkpointId : currentNode.id
      );
    }
    stopLocalVoice();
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
    } else if (currentNode.audioClipId) {
      playClip(currentNode.audioClipId);
    }
  }, [currentNode, game.started, isRewinding, nodeMap, playClip, stopLocalVoice]);

  useEffect(() => {
    if (!game.started || isRewinding || currentNode.appMode !== "chat") return;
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
  }, [currentNode, game.started, isRewinding, visibleMsgCount]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [visibleMsgCount, currentNode.id]);

  const chatReady =
    currentNode.appMode !== "chat" || visibleMsgCount >= currentNode.messages.length;

  useEffect(() => {
    if (
      !game.started ||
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
  }, [chatReady, currentNode, game.started, isRewinding, navigateToNode]);

  const handleUnlock = (e: FormEvent) => {
    e.preventDefault();
    audioEngine.unlock();
    audioEngine.playTap();
    audioEngine.haptic(25);
    for (const clip of story.audioClips) {
      if (!audioCacheRef.current.has(clip.id)) {
        const audio = new Audio(`${import.meta.env.BASE_URL}audio/${clip.id}.mp3`);
        audio.preload = "auto";
        audio.load();
        audioCacheRef.current.set(clip.id, audio);
      }
    }
    const cleanName = nameInput.trim() || "tú";
    setLastCheckpointId(story.startNodeId);
    setGame({
      ...createInitialState(game.muted),
      playerName: cleanName,
      started: true,
    });
  };

  const toggleMute = () => {
    const nextMuted = !game.muted;
    audioEngine.setMuted(nextMuted);
    if (nextMuted) {
      stopLocalVoice();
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
    stopLocalVoice();
    audioEngine.stopRing();
    audioEngine.playRewind();
    audioEngine.haptic([60, 40, 60, 40, 120]);
    setIsRewinding(true);

    const targetId =
      currentNode.checkpointId && nodeMap.has(currentNode.checkpointId)
        ? currentNode.checkpointId
        : lastCheckpointId;

    rewindTimerRef.current = window.setTimeout(() => {
      setIsRewinding(false);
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
    stopLocalVoice();
    audioEngine.stopRing();
    setSelectedGallery(null);
    setRemainingMs(null);
    setVisibleMsgCount(0);
    setLastCheckpointId(story.startNodeId);
    setGame(createInitialState(game.muted));
  };

  const nodeImage = currentNode.imageId ? imageMap.get(currentNode.imageId) : undefined;
  const nodeSpeaker = currentNode.speakerId ? charMap.get(currentNode.speakerId) : undefined;
  const nodeClip = currentNode.audioClipId ? clipMap.get(currentNode.audioClipId) : undefined;
  const countdownPct =
    remainingMs !== null && currentNode.countdownSeconds > 0
      ? Math.max(0, (remainingMs / (currentNode.countdownSeconds * 1000)) * 100)
      : 0;
  const batteryLow = game.battery < 20;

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
            <div className="choice-copy">
              <span className="choice-label">{t(choice.label)}</span>
              {choice.sublabel && <span className="choice-sublabel">{t(choice.sublabel)}</span>}
            </div>
            {choice.danger ? <AlertTriangle size={16} /> : <ChevronRight size={16} />}
          </button>
        ))}
      </div>
    );
  };

  const renderMessage = (msg: ChatMessage, idx: number) => {
    const senderChar =
      msg.from !== "you" && msg.from !== "system" ? charMap.get(msg.from) : undefined;
    const msgImg = msg.imageId ? imageMap.get(msg.imageId) : undefined;
    const msgClip = msg.audioClipId ? clipMap.get(msg.audioClipId) : undefined;
    const isPlaying = msg.audioClipId !== null && playingClipId === msg.audioClipId;

    return (
      <div key={`${currentNode.id}-${idx}`} className={`bubble bubble-${msg.from}`}>
        {senderChar && <span className="bubble-sender">{t(senderChar.displayName)}</span>}
        {msgImg && (
          <figure className="bubble-media">
            <img src={getImageSrc(msgImg)} alt={t(msgImg.caption)} />
            <figcaption>{t(msgImg.caption)}</figcaption>
          </figure>
        )}
        {msg.text && <p>{t(msg.text)}</p>}
        {msgClip && (
          <button
            type="button"
            className="voice-note-btn"
            onClick={() => {
              audioEngine.playTap();
              if (isPlaying) stopLocalVoice();
              else playClip(msgClip.id);
            }}
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} />}
            <VoiceWave active={isPlaying} />
            <span>{isPlaying ? "Escuchando..." : "Nota de voz"}</span>
          </button>
        )}
        <span className="bubble-time">{msg.time}</span>
      </div>
    );
  };

  const selectedImg = selectedGallery ? imageMap.get(selectedGallery.imageId) : undefined;

  return (
    <div className="phone-shell">
      <header className="status-bar">
        <span className="status-time">{realTime}</span>
        <div className="status-icons">
          <Wifi size={14} />
          <span className={`battery-indicator${batteryLow ? " battery-low" : ""}`}>
            {batteryLow ? <BatteryWarning size={15} /> : <Battery size={15} />}
            <span>{game.battery}%</span>
          </span>
          <button
            type="button"
            className="mute-btn"
            onClick={toggleMute}
            aria-label={game.muted ? "Activar sonido" : "Silenciar"}
          >
            {game.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
        </div>
      </header>

      {remainingMs !== null && currentNode.countdownSeconds > 0 && (
        <div className="countdown-bar" role="timer" aria-live="polite">
          <div className="countdown-fill" style={{ width: `${countdownPct}%` }} />
          <span className="countdown-label">{Math.ceil(remainingMs / 1000)}s</span>
        </div>
      )}

      {!game.started ? (
        <main className="setup-screen">
          <div className="setup-badge">
            <Lock size={16} />
            <span>THRILLER INTERACTIVO</span>
          </div>
          <h1>{story.title}</h1>
          <p className="setup-subtitle">{story.subtitle}</p>
          <p className="setup-logline">{story.bible.logline}</p>
          <form className="setup-form" onSubmit={handleUnlock}>
            <label htmlFor="player-name">¿Cómo te llamas?</label>
            <input
              id="player-name"
              type="text"
              maxLength={24}
              placeholder="Tu nombre de pila (opcional)"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              autoComplete="off"
            />
            <button type="submit" className="choice-btn">
              <span>Desbloquear</span>
              <ChevronRight size={18} />
            </button>
          </form>
        </main>
      ) : (
        <main className="screen-host">
          {currentNode.appMode === "lock" && (
            <section className="lock-screen">
              <div className="lock-clock">
                <Lock size={18} />
                <div className="lock-hour">{currentNode.headerTime}</div>
                <p className="lock-title">{t(currentNode.title)}</p>
              </div>
              {nodeImage && (
                <img className="screen-hero" src={getImageSrc(nodeImage)} alt={t(nodeImage.caption)} />
              )}
              <div className="lock-notification">
                <p>{t(currentNode.bodyText)}</p>
                {currentNode.subtitle && <small>{t(currentNode.subtitle)}</small>}
              </div>
              {renderChoices(currentNode.choices)}
            </section>
          )}

          {currentNode.appMode === "call" && (
            <section className="call-screen">
              <div className="call-header">
                {nodeClip ? <Phone size={24} /> : <PhoneIncoming size={24} />}
                <h2>{nodeSpeaker ? t(nodeSpeaker.displayName) : t(currentNode.title)}</h2>
                <p>{nodeSpeaker ? t(nodeSpeaker.phoneLabel) : currentNode.headerTime}</p>
              </div>
              {nodeImage && (
                <img className="call-avatar" src={getImageSrc(nodeImage)} alt={t(nodeImage.caption)} />
              )}
              <div className="call-audio-box">
                <VoiceWave active={playingClipId === currentNode.audioClipId && playingClipId !== null} />
                {nodeClip && (
                  <button
                    type="button"
                    className="replay-btn"
                    onClick={() => {
                      audioEngine.playTap();
                      if (playingClipId === nodeClip.id) stopLocalVoice();
                      else playClip(nodeClip.id);
                    }}
                  >
                    {playingClipId === nodeClip.id ? <Pause size={14} /> : <Play size={14} />}
                    <span>{playingClipId === nodeClip.id ? "Pausar voz" : "Escuchar voz"}</span>
                  </button>
                )}
              </div>
              {currentNode.bodyText && <p className="call-body">{t(currentNode.bodyText)}</p>}
              {(currentNode.subtitle || nodeClip?.text) && (
                <blockquote className="call-transcript">
                  {t(currentNode.subtitle || nodeClip?.text || "")}
                </blockquote>
              )}
              {renderChoices(currentNode.choices)}
            </section>
          )}

          {currentNode.appMode === "chat" && (
            <section className="chat-screen">
              <div className="chat-header">
                <div>
                  <h2>{nodeSpeaker ? t(nodeSpeaker.displayName) : t(currentNode.title)}</h2>
                  <span>{nodeSpeaker ? t(nodeSpeaker.phoneLabel) : currentNode.headerTime}</span>
                </div>
                <span className="chat-time">{currentNode.headerTime}</span>
              </div>
              <div className="chat-messages">
                {currentNode.bodyText && <div className="bubble bubble-system">{t(currentNode.bodyText)}</div>}
                {currentNode.messages.slice(0, visibleMsgCount).map(renderMessage)}
                {!chatReady && <div className="bubble bubble-system">Escribiendo...</div>}
                <div ref={chatEndRef} />
              </div>
              {chatReady && renderChoices(currentNode.choices)}
            </section>
          )}

          {currentNode.appMode === "camera" && (
            <section className="camera-screen">
              <div className="camera-hud">
                <span className="camera-rec">
                  <span className="rec-dot" />
                  REC
                </span>
                <span>
                  <Camera size={14} /> {currentNode.headerTime}
                </span>
              </div>
              <div className="camera-viewport">
                {nodeImage && <img src={getImageSrc(nodeImage)} alt={t(nodeImage.caption)} />}
                <div className="camera-overlay">
                  <h3>{t(currentNode.title)}</h3>
                  <p>{t(currentNode.bodyText)}</p>
                  {currentNode.subtitle && <small>{t(currentNode.subtitle)}</small>}
                </div>
              </div>
              {renderChoices(currentNode.choices)}
            </section>
          )}

          {currentNode.appMode === "gallery" && (
            <section className="gallery-screen">
              <div className="gallery-header">
                <div>
                  <h2>
                    <ImageIcon size={16} /> {t(currentNode.title)}
                  </h2>
                  <p>{t(currentNode.bodyText)}</p>
                </div>
                <span className="clue-counter">
                  {game.inspectedClues.length}/{story.galleryItems.length} EXIF
                </span>
              </div>
              <div className="gallery-grid">
                {story.galleryItems.map((item) => {
                  const thumb = imageMap.get(item.imageId);
                  const inspected = game.inspectedClues.includes(item.clueId);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`gallery-card${inspected ? " is-inspected" : ""}`}
                      onClick={() => handleOpenGallery(item)}
                    >
                      {thumb && <img src={getImageSrc(thumb)} alt={t(item.title)} />}
                      <div className="gallery-meta">
                        <span>{t(item.title)}</span>
                        <small>{item.timestamp}</small>
                      </div>
                    </button>
                  );
                })}
              </div>
              {renderChoices(currentNode.choices)}

              {selectedGallery && (
                <div className="exif-modal" role="dialog" aria-modal="true">
                  <div className="exif-card">
                    <div className="exif-top">
                      <h3>{t(selectedGallery.title)}</h3>
                      <button
                        type="button"
                        aria-label="Cerrar EXIF"
                        onClick={() => {
                          audioEngine.playTap();
                          setSelectedGallery(null);
                        }}
                      >
                        <X size={18} />
                      </button>
                    </div>
                    {selectedImg && (
                      <img src={getImageSrc(selectedImg)} alt={t(selectedImg.caption)} />
                    )}
                    <ul className="exif-list">
                      <li>
                        <Clock size={14} /> {selectedImg?.exif.time ?? selectedGallery.timestamp}
                      </li>
                      <li>
                        <MapPin size={14} /> {selectedImg?.exif.location ?? selectedGallery.location}
                      </li>
                      {selectedImg && (
                        <li>
                          <Info size={14} /> {selectedImg.exif.device} — {t(selectedImg.exif.note)}
                        </li>
                      )}
                    </ul>
                    <p className="exif-hint">{t(selectedGallery.clueHint)}</p>
                  </div>
                </div>
              )}
            </section>
          )}

          {currentNode.appMode === "video" && (
            <section className="video-screen">
              <div className="video-header">
                <Video size={16} />
                <h2>{t(currentNode.title)}</h2>
                <span>{currentNode.headerTime}</span>
              </div>
              <div className="video-player">
                {nodeImage && <img src={getImageSrc(nodeImage)} alt={t(nodeImage.caption)} />}
                <div className="video-controls">
                  <span className="rec-dot" />
                  {nodeClip && (
                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.playTap();
                        if (playingClipId === nodeClip.id) stopLocalVoice();
                        else playClip(nodeClip.id);
                      }}
                    >
                      {playingClipId === nodeClip.id ? <Pause size={15} /> : <Play size={15} />}
                    </button>
                  )}
                  <VoiceWave active={playingClipId === currentNode.audioClipId && playingClipId !== null} />
                </div>
              </div>
              {currentNode.bodyText && <p className="video-body">{t(currentNode.bodyText)}</p>}
              {(currentNode.subtitle || nodeClip?.text) && (
                <p className="video-subtitle">{t(currentNode.subtitle || nodeClip?.text || "")}</p>
              )}
              {renderChoices(currentNode.choices)}
            </section>
          )}

          {currentNode.appMode === "death" && (
            <section className="death-screen">
              <AlertTriangle size={34} />
              <span className="death-code">SEÑAL PERDIDA</span>
              <h2>{t(currentNode.title)}</h2>
              <p>{t(currentNode.bodyText)}</p>
              {currentNode.subtitle && <small>{t(currentNode.subtitle)}</small>}
              <div className="death-meta">Muertes registradas: {game.deaths}</div>
              <button
                type="button"
                className="choice-btn is-danger"
                onClick={handleRewind}
                disabled={isRewinding}
              >
                <RotateCcw size={16} />
                <span>{isRewinding ? "Rebobinando..." : "Rebobinar señal"}</span>
              </button>
            </section>
          )}

          {currentNode.appMode === "cliffhanger" && (
            <section className="cliffhanger-screen">
              <span className="cliff-badge">FIN DEL ACTO I</span>
              <h2>{t(currentNode.title)}</h2>
              <p>{t(currentNode.bodyText)}</p>
              {currentNode.subtitle && <p className="cliff-sub">{t(currentNode.subtitle)}</p>}
              <div className="cliff-stats">
                <div>
                  <span>Sujeto</span>
                  <strong>{game.playerName}</strong>
                </div>
                <div>
                  <span>Batería</span>
                  <strong>{game.battery}%</strong>
                </div>
                <div>
                  <span>Confianza</span>
                  <strong>{game.trust}</strong>
                </div>
                <div>
                  <span>Muertes</span>
                  <strong>{game.deaths}</strong>
                </div>
                <div>
                  <span>Pistas EXIF</span>
                  <strong>
                    {game.inspectedClues.length}/{story.galleryItems.length}
                  </strong>
                </div>
                <div>
                  <span>Decisiones</span>
                  <strong>{game.history.length}</strong>
                </div>
              </div>
              <p className="cliff-teaser">Próximamente — {story.bible.actOutline.act2}</p>
              <button type="button" className="choice-btn" onClick={handleRestart}>
                <RefreshCw size={16} />
                <span>Reiniciar Acto I</span>
              </button>
            </section>
          )}
        </main>
      )}

      {isRewinding && (
        <div className="rewind-flash" aria-hidden="true">
          <CanvasFx mode="rewind" />
        </div>
      )}
    </div>
  );
}

export default App;
