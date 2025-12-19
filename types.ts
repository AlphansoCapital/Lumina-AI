
export interface LightingSpecs {
  direction: string;
  intensity: string;
  colorTemperature: string;
}

export interface StylingAdvice {
  accessories: string[];
  placement: string;
  poses: string[];
}

export interface ArtDirectionSuggestion {
  title: string;
  description: string;
  lighting: string;
  lightingSpecs: LightingSpecs;
  styling: StylingAdvice;
  background: string;
  prompt: string;
}

export interface GenerationResult {
  id: string;
  imageUrl: string;
  prompt: string;
  artDirection: string;
  timestamp: number;
}

export interface CreativeControls {
  hyperRealism: boolean;
  cinematicLook: boolean;
}

export enum ColorGrade {
  NONE = "None",
  TEAL_ORANGE = "Cinematic Teal & Orange",
  VINTAGE = "Vintage Film",
  BW = "High-Contrast B&W",
}

export interface AppState {
  productImage: string | null;
  propsImage: string | null;
  modelImage: string | null;
  backgroundBase: string | null;
  customBackgroundImage: string | null;
  selectedBackgroundPresetId: string | null;
  suggestions: ArtDirectionSuggestion[];
  results: GenerationResult[];
  isGenerating: boolean;
  isAnalyzing: boolean;
  currentMood: string;
  productDescription: string;
  customPrompt: string;
  creativeControls: CreativeControls;
  colorGrade: ColorGrade;
}

export enum AspectRatio {
  SQUARE = "1:1",
  LANDSCAPE = "16:9",
  PORTRAIT = "9:16",
  CLASSIC = "4:3",
}
