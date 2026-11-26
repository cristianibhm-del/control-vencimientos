"use client";

import React, { useState, useEffect } from "react";
import * as XLSX from "xlsx";

interface Vencimiento {
  id: string;
  concepto: string;
  entidad: string;
  fechaVencimiento: string;
  importe: number;
  estado: "Pendiente" | "Pagado";
  notas: string;
}

const STORAGE_KEY = "control_vencimientos_v1";

export default function ControlVencimientosPage() {
  const [items, setItems] = useState<Vencimiento[]>([]);
  const [concepto, setConcepto] = useState("");
  const [entidad, setEntidad] = useState("");
  const [fechaVencimiento, setFechaVencimiento] = useState("");
  const [importe, setImporte] = useState("");
  const [notas, setNotas] = useState("");
  const [filtroEstado, setFiltroEstado] = useState<"Todos" | "Pendiente" | "Pagado">("Todos");
  const [busqueda, setBusqueda] = useState("");

  useEffect(() => {
    try {
      const guardado = localStorage.getItem(STORAGE_KEY);
      if (guardado) setItems(JSON.parse(guardado));
    } catch {
      // Ignorar si no hay datos previos
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }, [items]);

  const agregarVencimiento = (e: React.FormEvent) => {
    e.preventDefault();
    if (!concepto.trim() || !fechaVencimiento || !importe) return;

    const nuevo: Vencimiento = {
      id: crypto.randomUUID(),
      concepto: concepto.trim(),
      entidad: entidad.trim() || "—",
      fechaVencimiento,
      importe: parseFloat(importe) || 0,
      estado: "Pendiente",
      notas: notas.trim(),
    };

    setItems((prev) =>
      [...prev, nuevo].sort((a, b) => a.fechaVencimiento.localeCompare(b.fechaVencimiento))
    );
    setConcepto("");
    setEntidad("");
    setFechaVencimiento("");
    setImporte("");
    setNotas("");
  };

  const alternarEstado = (id: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, estado: item.estado === "Pendiente" ? "Pagado" : "Pendiente" }
          : item
      )
    );
  };

  const eliminarItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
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
      "Fecha Vencimiento": i.fechaVencimiento,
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
    .reduce((acc, i) => acc + i.importe, 0);

  const proximos7Dias = items.filter((i) => {
    if (i.estado !== "Pendiente") return false;
    const dias = calcularDiasRestantes(i.fechaVencimiento);
    return dias >= 0 && dias <= 7;
  }).length;

  const vencidos = items.filter(
    (i) => i.estado === "Pendiente" && calcularDiasRestantes(i.fechaVencimiento) < 0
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
              Gestión de cobros, pagos, pólizas y fechas límite
            </p>
          </div>
          <button
            onClick={exportarExcel}
            disabled={items.length === 0}
            className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
          >
            Exportar a Excel (.xlsx)
          </button>
        </header>

        {/* Resumen */}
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

        {/* Formulario */}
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

        {/* Filtros */}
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

        {/* Tabla */}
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
              {filtrados.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    No hay vencimientos registrados con este filtro.
                  </td>
                </tr>
              ) : (
                filtrados.map((item) => {
                  const dias = calcularDiasRestantes(item.fechaVencimiento);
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
                      <td className="py-3 px-4 text-slate-600">{item.fechaVencimiento}</td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${badgePlazo}`}>
                          {textoPlazo}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-semibold">
                        {item.importe.toLocaleString("es-ES", {
                          style: "currency",
                          currency: "EUR",
                        })}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          onClick={() => alternarEstado(item.id)}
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
