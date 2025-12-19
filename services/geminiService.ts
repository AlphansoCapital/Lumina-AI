
import { GoogleGenAI, Type } from "@google/genai";
import { ArtDirectionSuggestion } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });

/**
 * Analyzes a product image and returns highly detailed art direction suggestions
 * including styling, lighting, and placement advice.
 */
export const getArtDirection = async (
  imageBase64: string, 
  mood: string, 
  productDescription?: string
): Promise<ArtDirectionSuggestion[]> => {
  const model = "gemini-3-flash-preview";
  
  const descriptionContext = productDescription 
    ? `The user has provided the following description of the product: "${productDescription}". Use this to tailor your creative suggestions.`
    : "The product type and details should be inferred primarily from the image.";

  const prompt = `
    You are a professional Creative Lead and Art Director for premium brand photography. 
    Analyze the uploaded product image and provide 5 diverse art direction suggestions.
    
    ${descriptionContext}
    
    Desired mood: ${mood}.
    
    For each suggestion, provide:
    1. A catchy concept title.
    2. A creative narrative description.
    3. Technical Lighting Specs: Direction (e.g., 'Rembrandt', 'Backlit'), Intensity ('Soft', 'Hard'), and Color Temperature (e.g., '3200K', '5600K').
    4. Styling Advice: 2-3 complementary accessories/props, specific product placement advice, and if applicable, model poses.
    5. Background: A rich description of the environment.
    6. Prompt: A specific AI prompt for gemini-2.5-flash-image that incorporates all these elements to create a high-end lifestyle shot.
  `;

  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        parts: [
          { inlineData: { data: imageBase64.split(',')[1], mimeType: 'image/png' } },
          { text: prompt }
        ]
      }
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            description: { type: Type.STRING },
            lighting: { type: Type.STRING },
            lightingSpecs: {
              type: Type.OBJECT,
              properties: {
                direction: { type: Type.STRING },
                intensity: { type: Type.STRING },
                colorTemperature: { type: Type.STRING }
              },
              required: ["direction", "intensity", "colorTemperature"]
            },
            styling: {
              type: Type.OBJECT,
              properties: {
                accessories: { type: Type.ARRAY, items: { type: Type.STRING } },
                placement: { type: Type.STRING },
                poses: { type: Type.ARRAY, items: { type: Type.STRING } }
              },
              required: ["accessories", "placement", "poses"]
            },
            background: { type: Type.STRING },
            prompt: { type: Type.STRING }
          },
          required: ["title", "description", "lighting", "lightingSpecs", "styling", "background", "prompt"]
        }
      }
    }
  });

  try {
    return JSON.parse(response.text);
  } catch (e) {
    console.error("Failed to parse AI response:", e);
    return [];
  }
};

/**
 * Generates the professional shoot image.
 */
export const generateModelShoot = async (
  baseImage: string, 
  directionPrompt: string, 
  aspectRatio: string = "1:1",
  backgroundImage?: string | null
): Promise<string> => {
  const model = "gemini-2.5-flash-image";
  
  const parts: any[] = [
    { inlineData: { data: baseImage.split(',')[1], mimeType: 'image/png' } }
  ];

  if (backgroundImage) {
    parts.push({ inlineData: { data: backgroundImage.split(',')[1], mimeType: 'image/png' } });
  }

  const finalPrompt = `High-end commercial product shoot. 
    ${backgroundImage ? "Use the provided background image as the environment for the product." : ""}
    Concept: ${directionPrompt}. 
    Ensure the product from the input image is perfectly preserved and integrated with correct shadows, perspective, and reflections matching the lighting of the scene. 
    Professional color grading, studio quality, 8k, photorealistic.`;

  parts.push({ text: finalPrompt });

  const response = await ai.models.generateContent({
    model,
    contents: {
      parts: parts
    },
    config: {
      imageConfig: {
        aspectRatio: aspectRatio as any
      }
    }
  });

  let generatedImageUrl = '';
  for (const part of response.candidates[0].content.parts) {
    if (part.inlineData) {
      generatedImageUrl = `data:image/png;base64,${part.inlineData.data}`;
      break;
    }
  }

  if (!generatedImageUrl) {
    throw new Error("No image was generated.");
  }

  return generatedImageUrl;
};
