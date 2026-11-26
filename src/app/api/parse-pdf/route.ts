import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No se recibió ningún PDF." }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const base64Data = Buffer.from(arrayBuffer).toString("base64");

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType: file.type || "application/pdf",
                data: base64Data,
              },
            },
            {
              text: `Extrae de este documento los datos de vencimiento y devuélvelos ÚNICAMENTE en JSON válido con esta estructura exacta:
{
  "concepto": "string breve (ej. Factura 2026-045)",
  "entidad": "string (cliente, proveedor, aseguradora o entidad)",
  "fecha_vencimiento": "YYYY-MM-DD o cadena vacía si no aparece",
  "importe": number (importe total numérico sin símbolos de moneda, ej. 1250.50),
  "notas": "string (referencias, IBAN, condiciones o detalles relevantes)"
}`,
            },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
      },
    });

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
