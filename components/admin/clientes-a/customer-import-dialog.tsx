"use client";

import { useId, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import {
  clubCustomersQK,
  clubCustomersService,
  type ClubCustomersImportReport,
} from "@/lib/services/club-customers";
import { formatCount } from "@/lib/format";
import { toast } from "@/lib/toast";

const MAX_BYTES = 1024 * 1024;

// BOM y «;» para que Excel en español lo abra bien y lo lea por columnas
const TEMPLATE =
  "﻿nombre;email;telefono;socio;numero_socio;fecha_alta;fecha_nacimiento;etiquetas;notas\r\n" +
  "Ana García;ana@ejemplo.com;600112233;sí;A-001;15/03/2023;12/05/1985;Profe|Zurdo;Prefiere pistas por la tarde\r\n" +
  "Luis Pérez;;611223344;no;;;;;\r\n";

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([TEMPLATE], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "plantilla-clientes.csv";
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * «Importar» clientes desde un CSV, en tres pasos: elegir el fichero, ver lo
 * que entra y lo que no (el servidor lo comprueba sin guardar nada) y
 * confirmar. El parseo y la validación son solo del servidor.
 */
export function CustomerImportDialog({ clubId, onClose }: { clubId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const fileId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  // El fichero que vale ahora: la respuesta de la comprobación de otro (se cambió de fichero mientras tanto) se descarta
  const currentFile = useRef<File | null>(null);
  const [preview, setPreview] = useState<ClubCustomersImportReport | null>(null);
  const [result, setResult] = useState<ClubCustomersImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const check = useMutation({
    mutationFn: (f: File) => clubCustomersService.importCsv(clubId, f, true),
    onSuccess: (report, f) => {
      if (f === currentFile.current) setPreview(report);
    },
    onError: (e: Error, f) => {
      if (f !== currentFile.current) return;
      setPreview(null);
      setError(e.message);
    },
  });
  const confirm = useMutation({
    mutationFn: () => clubCustomersService.importCsv(clubId, file!, false),
    onSuccess: (report) => {
      setResult(report);
      void qc.invalidateQueries({ queryKey: clubCustomersQK.all(clubId) });
      toast.success(formatCount(report.created, "cliente importado", "clientes importados"));
    },
    onError: (e: Error) => setError(e.message),
  });

  const reset = () => {
    currentFile.current = null;
    setFile(null);
    setPreview(null);
    setResult(null);
    setError(null);
    check.reset();
    confirm.reset();
    if (input.current) input.current.value = "";
  };

  const pick = (f: File | undefined) => {
    currentFile.current = f ?? null;
    check.reset();
    setPreview(null);
    setError(null);
    if (!f) return setFile(null);
    setFile(f);
    if (!/\.csv$/i.test(f.name)) return setError("El fichero debe ser un .csv (en Excel: Guardar como «CSV UTF-8»)");
    if (f.size > MAX_BYTES) return setError("El fichero supera 1 MB");
    check.mutate(f);
  };

  const step = result ? 3 : preview ? 2 : 1;
  const report = result ?? preview;

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Importar clientes"
      description={`Paso ${step} de 3`}
      size="lg"
      busy={confirm.isPending}
      footer={
        <ModalFooter
          secondary={
            step === 2 ? (
              <Button variant="secondary" size="md" onClick={reset} disabled={confirm.isPending}>
                Elegir otro fichero
              </Button>
            ) : step === 1 ? (
              <Button variant="secondary" size="md" onClick={onClose}>
                Cancelar
              </Button>
            ) : undefined
          }
          primary={
            step === 2 ? (
              <Button
                size="md"
                disabled={!preview || preview.toCreate === 0}
                loading={confirm.isPending}
                onClick={() => {
                  setError(null);
                  confirm.mutate();
                }}
              >
                Importar {formatCount(preview?.toCreate ?? 0, "cliente", "clientes")}
              </Button>
            ) : step === 3 ? (
              <Button size="md" onClick={onClose}>
                Cerrar
              </Button>
            ) : undefined
          }
        />
      }
    >
      <div className="space-y-4 text-sm">
        {step === 1 && (
          <>
            <p className="text-muted-foreground">
              Sube un CSV con tu lista de clientes y socios (máximo 2.000 filas y 1 MB). En Excel: Guardar como «CSV UTF-8».
              Solo es obligatorio el nombre. La columna fecha_nacimiento (dd/mm/aaaa) es opcional: con ella se sabe quién es
              menor. Antes de guardar nada verás qué entra y qué no.
            </p>
            <Button type="button" variant="secondary" size="md" iconStart={Download} onClick={downloadTemplate}>
              Descargar plantilla
            </Button>
            <Field label="Fichero CSV" id={fileId}>
              <input
                ref={input}
                id={fileId}
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => pick(e.target.files?.[0])}
                className="block w-full text-sm text-foreground file:mr-3 file:h-(--control-h-sm) file:cursor-pointer file:rounded-lg file:border file:border-control file:bg-surface file:px-3 file:text-sm file:font-medium file:text-foreground"
              />
            </Field>
            {check.isPending && (
              <div className="space-y-2">
                <p className="text-muted-foreground">Comprobando el fichero…</p>
                <Skeleton variant="line" />
              </div>
            )}
          </>
        )}

        {report && (
          <>
            <p className="font-medium">
              {step === 3
                ? `Importación terminada: ${formatCount(report.created, "cliente añadido", "clientes añadidos")}.`
                : `${report.toCreate} de ${report.total} filas entrarán.`}
            </p>
            <ul className="space-y-1 text-muted-foreground">
              <li>Filas del fichero: {report.total}</li>
              <li>
                {step === 3 ? "Añadidos" : "Entrarán"}: {step === 3 ? report.created : report.toCreate}
              </li>
              <li>Repetidos, no se importan: {report.duplicates.length}</li>
              <li>Con errores, no se importan: {report.errors.length}</li>
            </ul>
            <IssueList title="Repetidos" items={report.duplicates.map((d) => ({ line: d.line, text: d.reason }))} />
            <IssueList title="Errores" items={report.errors.map((d) => ({ line: d.line, text: d.message }))} />
          </>
        )}

        {error && <Banner tone="danger">{error}</Banner>}
      </div>
    </Modal>
  );
}

function IssueList({ title, items }: { title: string; items: { line: number; text: string }[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</p>
      <ul className="max-h-40 space-y-0.5 overflow-y-auto rounded-lg border border-border p-2 text-xs">
        {items.map((i) => (
          <li key={`${i.line}-${i.text}`}>
            Línea {i.line}: {i.text}
          </li>
        ))}
      </ul>
    </div>
  );
}
