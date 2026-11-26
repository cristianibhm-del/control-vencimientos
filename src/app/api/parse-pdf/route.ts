import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const MODELS = ["gemini-3.8-flash", "gemini-2.5-flash-lite", "gemini-3-flash-preview"];

function isTransientError(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return text.includes("503") || text.includes("UNAVAILABLE") || text.includes("429");
}

async function generateWithFallback(base64Data: string, mimeType: string, prompt: string) {
  let lastError: unknown;

  for (const model of MODELS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return await ai.models.generateContent({
          model,
          contents: [
            {
              role: "user",
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: base64Data,
                  },
                },
                { text: prompt },
              ],
            },
          ],
          config: {
            responseMimeType: "application/json",
          },
        });
      } catch (err) {
        lastError = err;
        if (!isTransientError(err)) {
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
      }
    }
  }

  throw lastError;
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No se recibió ningún PDF." }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const base64Data = Buffer.from(arrayBuffer).toString("base64");

    const prompt = `Extrae de este documento los datos de vencimiento y devuélvelos ÚNICAMENTE en JSON válido con esta estructura exacta:
{
  "concepto": "string breve (ej. Factura 2026-045)",
  "entidad": "string (cliente, proveedor, aseguradora o entidad)",
  "fecha_vencimiento": "YYYY-MM-DD o cadena vacía si no aparece",
  "importe": number (importe total numérico sin símbolos de moneda, ej. 1250.50),
  "notas": "string (referencias, IBAN, condiciones o detalles relevantes)"
}`;

    const response = await generateWithFallback(
      base64Data,
      file.type || "application/pdf",
      prompt
    );

    const texto = response.text || "{}";
    const parsed = JSON.parse(texto);

    return NextResponse.json({
      concepto: typeof parsed.concepto === "string" ? parsed.concepto : file.name.replace(/\.pdf$/i, ""),
      entidad: typeof parsed.entidad === "string" ? parsed.entidad : "",
      fecha_vencimiento: typeof parsed.fecha_vencimiento === "string" ? parsed.fecha_vencimiento : "",
      importe: typeof parsed.importe === "number" ? parsed.importe : Number(parsed.importe) || 0,
      notas: typeof parsed.notas === "string" ? parsed.notas : "",
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error al procesar el PDF.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
