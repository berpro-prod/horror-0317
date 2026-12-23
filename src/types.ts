export type CharacterId = 'future_self' | 'parasite' | 'marta';

export type FxProfile =
  | 'clean_phone'
  | 'voice_note'
  | 'parasite_subtle'
  | 'parasite_glitch';

export type AppMode =
  | 'lock'
  | 'call'
  | 'chat'
  | 'camera'
  | 'gallery'
  | 'video'
  | 'death'
  | 'cliffhanger';

export type MessageSender = CharacterId | 'system' | 'you';

export interface ActOutline {
  act1: string;
  act2: string;
  act3: string;
  trueEndingCondition: string;
}

export interface StoryBible {
  logline: string;
  setting: string;
  rulesOfTheParasite: string[];
  actOutline: ActOutline;
}

export interface Character {
  id: CharacterId;
  displayName: string;
  phoneLabel: string;
  voice: string;
  role: string;
}

export interface ImageExif {
  time: string;
  device: string;
  location: string;
  note: string;
}

export interface StoryImage {
  id: string;
  filename: string;
  caption: string;
  exif: ImageExif;
  prompt: string;
}

export interface AudioClip {
  id: string;
  speaker: CharacterId;
  voice: string;
  style: string;
  fxProfile: FxProfile;
  text: string;
}

export interface GalleryItem {
  id: string;
  imageId: string;
  title: string;
  timestamp: string;
  location: string;
  clueId: string;
  clueHint: string;
}

export interface ChatMessage {
  from: MessageSender;
  text: string;
  time: string;
  delayMs: number;
  audioClipId: string | null;
  imageId: string | null;
}

export interface StoryChoice {
  id: string;
  label: string;
  sublabel?: string;
  nextId: string;
  batteryDelta: number;
  trustDelta: number;
  setFlag: string | null;
  danger: boolean;
}

export interface StoryNode {
  id: string;
  appMode: AppMode;
  title: string;
  headerTime: string;
  batteryDelta: number;
  imageId: string | null;
  speakerId: CharacterId | null;
  audioClipId: string | null;
  checkpointId: string | null;
  countdownSeconds: number;
  timeoutNextId: string | null;
  messages: ChatMessage[];
  bodyText: string;
  subtitle: string;
  choices: StoryChoice[];
}

export interface StoryData {
  title: string;
  subtitle: string;
  bible: StoryBible;
  characters: Character[];
  images: StoryImage[];
  audioClips: AudioClip[];
  galleryItems: GalleryItem[];
  startNodeId: string;
  nodes: StoryNode[];
}

export interface GameState {
  playerName: string;
  currentNodeId: string;
  battery: number;
  trust: number;
  deaths: number;
  flags: Record<string, boolean>;
  inspectedClues: string[];
  history: string[];
  muted: boolean;
  started: boolean;
}
