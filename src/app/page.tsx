"use client";

import React, { useState, useEffect, useCallback } from "react";
import { createClient } from "@supabase/supabase-js";
import * as XLSX from "xlsx";

interface Vencimiento {
  id: string;
  concepto: string;
  entidad: string;
  fecha_vencimiento: string;
  importe: number;
  estado: "Pendiente" | "Pagado";
  notas: string;
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "";
const supabase =
  supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

export default function ControlVencimientosPage() {
  const [items, setItems] = useState<Vencimiento[]>([]);
  const [cargando, setCargando] = useState(true);
  const [leyendoPdf, setLeyendoPdf] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [infoPdf, setInfoPdf] = useState("");
  const [concepto, setConcepto] = useState("");
  const [entidad, setEntidad] = useState("");
  const [fechaVencimiento, setFechaVencimiento] = useState("");
  const [importe, setImporte] = useState("");
  const [notas, setNotas] = useState("");
  const [filtroEstado, setFiltroEstado] = useState<"Todos" | "Pendiente" | "Pagado">("Todos");
  const [busqueda, setBusqueda] = useState("");

  const cargarVencimientos = useCallback(async () => {
    if (!supabase) {
      setErrorMsg(
        "Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY en Vercel."
      );
      setCargando(false);
      return;
    }
    setCargando(true);
    setErrorMsg("");
    const { data, error } = await supabase
      .from("vencimientos")
      .select("*")
      .order("fecha_vencimiento", { ascending: true });

    if (error) {
      setErrorMsg(error.message);
    } else {
      setItems((data as Vencimiento[]) || []);
    }
    setCargando(false);
  }, []);

  useEffect(() => {
    cargarVencimientos();
  }, [cargarVencimientos]);

  const manejarSubidaPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLeyendoPdf(true);
    setErrorMsg("");
    setInfoPdf("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/parse-pdf", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "No se pudo leer el PDF.");
      }

      if (data.concepto) setConcepto(data.concepto);
      if (data.entidad) setEntidad(data.entidad);
      if (data.fecha_vencimiento) setFechaVencimiento(data.fecha_vencimiento);
      if (data.importe !== undefined && data.importe !== null) {
        setImporte(String(data.importe));
      }
      if (data.notas) setNotas(data.notas);

      setInfoPdf(`Datos extraídos de "${file.name}". Revísalos y pulsa "+ Añadir" para guardar.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error al analizar el PDF.";
      setErrorMsg(msg);
    } finally {
      setLeyendoPdf(false);
      e.target.value = "";
    }
  };

  const agregarVencimiento = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !concepto.trim() || !fechaVencimiento || !importe) return;

    setErrorMsg("");
    setInfoPdf("");
    const { data, error } = await supabase
      .from("vencimientos")
      .insert([
        {
          concepto: concepto.trim(),
          entidad: entidad.trim() || "—",
          fecha_vencimiento: fechaVencimiento,
          importe: parseFloat(importe) || 0,
          estado: "Pendiente",
          notas: notas.trim(),
        },
      ])
      .select()
      .single();

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    if (data) {
      setItems((prev) =>
        [...prev, data as Vencimiento].sort((a, b) =>
          a.fecha_vencimiento.localeCompare(b.fecha_vencimiento)
        )
      );
    }
    setConcepto("");
    setEntidad("");
    setFechaVencimiento("");
    setImporte("");
    setNotas("");
  };

  const alternarEstado = async (item: Vencimiento) => {
    if (!supabase) return;
    const nuevoEstado = item.estado === "Pendiente" ? "Pagado" : "Pendiente";
    const { error } = await supabase
      .from("vencimientos")
      .update({ estado: nuevoEstado })
      .eq("id", item.id);

    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setItems((prev) =>
      prev.map((row) => (row.id === item.id ? { ...row, estado: nuevoEstado } : row))
    );
  };

  const eliminarItem = async (id: string) => {
    if (!supabase) return;
    const { error } = await supabase.from("vencimientos").delete().eq("id", id);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setItems((prev) => prev.filter((row) => row.id !== id));
  };

  const calcularDiasRestantes = (fecha: string) => {
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const objetivo = new Date(fecha + "T00:00:00");
    return Math.round((objetivo.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));
  };

  const exportarExcel = () => {
    const datos = items.map((i) => ({
      Concepto: i.concepto,
      "Cliente / Proveedor": i.entidad,
      "Fecha Vencimiento": i.fecha_vencimiento,
      "Importe (€)": i.importe,
      Estado: i.estado,
      Notas: i.notas,
    }));
    const hoja = XLSX.utils.json_to_sheet(datos);
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, "Vencimientos");
    XLSX.writeFile(libro, `control-vencimientos-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const filtrados = items.filter((item) => {
    const coincideEstado = filtroEstado === "Todos" || item.estado === filtroEstado;
    const texto = busqueda.toLowerCase();
    const coincideTexto =
      item.concepto.toLowerCase().includes(texto) ||
      item.entidad.toLowerCase().includes(texto) ||
      item.notas.toLowerCase().includes(texto);
    return coincideEstado && coincideTexto;
  });

  const totalPendiente = items
    .filter((i) => i.estado === "Pendiente")
    .reduce((acc, i) => acc + Number(i.importe), 0);

  const proximos7Dias = items.filter((i) => {
    if (i.estado !== "Pendiente") return false;
    const dias = calcularDiasRestantes(i.fecha_vencimiento);
    return dias >= 0 && dias <= 7;
  }).length;

  const vencidos = items.filter(
    (i) => i.estado === "Pendiente" && calcularDiasRestantes(i.fecha_vencimiento) < 0
  ).length;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Control de Vencimientos
            </h1>
            <p className="text-sm text-slate-500">
              Sincronizado con Supabase · Carga de PDF y exportación a Excel
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 cursor-pointer">
              {leyendoPdf ? "Leyendo PDF..." : "Subir PDF"}
              <input
                type="file"
                accept="application/pdf"
                onChange={manejarSubidaPdf}
                disabled={leyendoPdf}
                className="hidden"
              />
            </label>
            <button
              onClick={exportarExcel}
              disabled={items.length === 0}
              className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
            >
              Exportar a Excel (.xlsx)
            </button>
          </div>
        </header>

        {infoPdf && (
          <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-sm text-indigo-800">
            {infoPdf}
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
            {errorMsg}
          </div>
        )}

        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <p className="text-xs font-medium text-slate-500 uppercase">Total Pendiente</p>
            <p className="text-2xl font-bold mt-1">
              {totalPendiente.toLocaleString("es-ES", { style: "currency", currency: "EUR" })}
            </p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <p className="text-xs font-medium text-amber-600 uppercase">Vencen en ≤ 7 días</p>
            <p className="text-2xl font-bold mt-1 text-amber-600">{proximos7Dias}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <p className="text-xs font-medium text-rose-600 uppercase">Vencidos sin pagar</p>
            <p className="text-2xl font-bold mt-1 text-rose-600">{vencidos}</p>
          </div>
        </section>

        <form
          onSubmit={agregarVencimiento}
          className="bg-white p-4 md:p-6 rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 md:grid-cols-6 gap-3"
        >
          <input
            type="text"
            placeholder="Concepto (ej. Factura #104)"
            value={concepto}
            onChange={(e) => setConcepto(e.target.value)}
            required
            className="md:col-span-2 px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
          <input
            type="text"
            placeholder="Cliente / Proveedor"
            value={entidad}
            onChange={(e) => setEntidad(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
          <input
            type="date"
            value={fechaVencimiento}
            onChange={(e) => setFechaVencimiento(e.target.value)}
            required
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
          <input
            type="number"
            step="0.01"
            placeholder="Importe (€)"
            value={importe}
            onChange={(e) => setImporte(e.target.value)}
            required
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 cursor-pointer"
          >
            + Añadir
          </button>
          <input
            type="text"
            placeholder="Notas opcionales..."
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            className="md:col-span-6 px-3 py-2 rounded-lg border border-slate-200 text-sm"
          />
        </form>

        <section className="flex flex-col sm:flex-row gap-3 justify-between">
          <input
            type="text"
            placeholder="Buscar por concepto, entidad o nota..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="sm:w-80 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
          />
          <div className="flex gap-2">
            {(["Todos", "Pendiente", "Pagado"] as const).map((estado) => (
              <button
                key={estado}
                onClick={() => setFiltroEstado(estado)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium cursor-pointer ${
                  filtroEstado === estado
                    ? "bg-slate-900 text-white"
                    : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {estado}
              </button>
            ))}
          </div>
        </section>

        <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-3 px-4 font-semibold">Concepto</th>
                <th className="py-3 px-4 font-semibold">Entidad</th>
                <th className="py-3 px-4 font-semibold">Vencimiento</th>
                <th className="py-3 px-4 font-semibold">Plazo</th>
                <th className="py-3 px-4 font-semibold text-right">Importe</th>
                <th className="py-3 px-4 font-semibold">Estado</th>
                <th className="py-3 px-4 font-semibold text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {cargando ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Cargando vencimientos desde Supabase...
                  </td>
                </tr>
              ) : filtrados.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    No hay vencimientos registrados con este filtro.
                  </td>
                </tr>
              ) : (
                filtrados.map((item) => {
                  const dias = calcularDiasRestantes(item.fecha_vencimiento);
                  let badgePlazo = "bg-slate-100 text-slate-600";
                  let textoPlazo = `En ${dias} días`;

                  if (item.estado === "Pagado") {
                    textoPlazo = "Completado";
                  } else if (dias < 0) {
                    badgePlazo = "bg-rose-100 text-rose-700";
                    textoPlazo = `Vencido (${Math.abs(dias)}d)`;
                  } else if (dias <= 7) {
                    badgePlazo = "bg-amber-100 text-amber-700";
                    textoPlazo = dias === 0 ? "Vence hoy" : `En ${dias}d`;
                  }

                  return (
                    <tr key={item.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="py-3 px-4 font-medium">
                        <div>{item.concepto}</div>
                        {item.notas && <div className="text-xs text-slate-400">{item.notas}</div>}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{item.entidad}</td>
                      <td className="py-3 px-4 text-slate-600">{item.fecha_vencimiento}</td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${badgePlazo}`}>
                          {textoPlazo}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-semibold">
                        {Number(item.importe).toLocaleString("es-ES", {
                          style: "currency",
                          currency: "EUR",
                        })}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          onClick={() => alternarEstado(item)}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer ${
                            item.estado === "Pagado"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {item.estado}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => eliminarItem(item.id)}
                          className="text-xs text-rose-600 hover:underline cursor-pointer"
                        >
                          Eliminar
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </section>
      </div>
    </main>
  );
}
