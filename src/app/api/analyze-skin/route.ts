import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { skinConditionsKnowledgeBase } from "@/lib/skin-conditions";

// Initialize the Google Gen AI SDK
const ai = new GoogleGenAI({});

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const imageFile = formData.get("image") as File;

    if (!imageFile) {
      return NextResponse.json(
        { error: "No image provided" },
        { status: 400 }
      );
    }

    // Convert the image file to base64
    const arrayBuffer = await imageFile.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const base64Image = buffer.toString("base64");

    const prompt = `
You are a highly advanced AI dermatology and skin analysis assistant. Carefully examine the provided face image and detect ALL visible individual skin issues.

KNOWLEDGE BASE:
${skinConditionsKnowledgeBase}

DETECTION TASK:
Look at the face image very carefully. For each distinct visible skin issue (acne/pimple, blackhead, whitehead, scar, dark spot, wrinkle line, enlarged pore, eye bag, etc.), you must mark its EXACT individual location as a small circle on the face — exactly like a dermatologist would mark individual spots during an examination.

GROUPING RULES:
- Group all detected spots/marks by their TYPE (e.g., all pimples under "Acne", all blackheads under "Blackheads", etc.)
- For each issue TYPE, provide a list of INDIVIDUAL CIRCLE MARKERS, one per visible spot/instance
- Each circle marker has: x, y (the exact center of that spot, as a fraction of image width/height) and r (the radius of the circle as a fraction of image width, sized to match the actual size of that spot — typically 0.008 to 0.035)
- IMPORTANT: x and y are NORMALIZED from 0.0 to 1.0 (0.0 = left/top edge, 1.0 = right/bottom edge of the full image)

WHAT TO DETECT AND MARK:
- Each individual pimple, papule, or pustule → small circle centered on it
- Each visible blackhead or whitehead → tiny circle on that pore
- Each acne scar or pit → circle around it
- Each dark spot or pigmentation patch → circle centered on it
- Each visible deep wrinkle → one or more circles along it
- Under-eye area (puffy or dark) → circle centered under each eye
- Dehydrated/dry patches → circle on the driest looking area

COLORS PER ISSUE TYPE:
- Acne / Pimples: #CC3300
- Whiteheads: #AAAAAA
- Blackheads: #444444
- Scar: #FF69B4
- Pigmentation: #8B4513
- Wrinkles: #FF8C00
- Enlarged Pores: #9370DB
- Eye Bags: #4169E1
- Dehydrated Skin: #00CED1
- Other: choose appropriate color

Respond STRICTLY in JSON. No markdown. No code blocks. No extra text. Use EXACTLY this schema:
{
  "overallSummary": "1-2 sentence skin assessment",
  "overallScore": 72,
  "issueGroups": [
    {
      "id": "acne",
      "name": "Acne",
      "severity": "moderate",
      "color": "#CC3300",
      "description": "Brief description of what is seen",
      "recommendations": ["Rec 1", "Rec 2", "Rec 3"],
      "circles": [
        { "x": 0.38, "y": 0.52, "r": 0.018 },
        { "x": 0.61, "y": 0.49, "r": 0.012 }
      ]
    }
  ]
}

Where:
- overallScore is 0 (worst) to 100 (perfect)
- x, y, r are all normalized 0.0–1.0 values (r relative to image WIDTH)
- circles should be accurate and numerous — mark every single visible spot you can see
- If no issues detected, return empty issueGroups array
`;

    const response = await ai.models.generateContent({
      model: "gemini-3.1-flash-lite",
      contents: [
        {
          role: "user",
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: imageFile.type,
                data: base64Image,
              }
            }
          ]
        }
      ]
    });

    const responseText = response.text;
    if (!responseText) {
      throw new Error("Failed to generate a response from the AI.");
    }

    // Strip markdown code fences if present
    const jsonString = responseText.replace(/```json/gi, "").replace(/```/g, "").trim();
    const result = JSON.parse(jsonString);

    return NextResponse.json(result);
  } catch (error: any) {
    console.error("Skin analysis error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to analyze the image." },
      { status: 500 }
    );
  }
}
