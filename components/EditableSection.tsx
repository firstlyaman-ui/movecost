"use client";

import { useState } from "react";
import type { Section } from "@/lib/calc";

const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

interface Props {
  s: Section;
  extra?: React.ReactNode;
  hasEdits: boolean;
  onEdit: (key: string, min: number, avg: number) => void;
  onRemove: (key: string, custom: boolean) => void;
  onAdd: (label: string, min: number, avg: number) => void;
  onReset: () => void;
}

export default function EditableSection({ s, extra, hasEdits, onEdit, onRemove, onAdd, onReset }: Props) {
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState("");
  const [nMin, setNMin] = useState("");
  const [nAvg, setNAvg] = useState("");

  function add() {
    const min = Number(nMin) || 0;
    const avg = Number(nAvg) || min;
    if (!label.trim() || (min <= 0 && avg <= 0)) return;
    onAdd(label.trim(), min, avg);
    setLabel(""); setNMin(""); setNAvg("");
  }

  return (
    <div className="card">
      <div className="sec-head">
        <h3>{s.title}</h3>
        <div className="sec-actions">
          {hasEdits && <button className="mini ghost" onClick={onReset} title="Undo all changes in this section">Reset</button>}
          <button className={`mini ${editing ? "on" : ""}`} onClick={() => setEditing(!editing)} aria-pressed={editing}>
            {editing ? "Done" : "Edit"}
          </button>
        </div>
      </div>
      <table className="tbl">
        <thead><tr><th>Item</th><th className="num">Minimum</th><th className="num">Average</th>{editing && <th aria-label="Remove" />}</tr></thead>
        <tbody>
          {s.lines.map((l) => (
            <tr key={l.key} className={l.edited || l.custom ? "changed" : ""}>
              <td>
                {l.label}
                {l.custom && <span className="tag">custom</span>}
                {l.edited && !l.custom && <span className="tag">edited</span>}
                {l.note && !editing && <div className="note">{l.note}</div>}
              </td>
              {editing ? (
                <>
                  <td className="num"><input className="amt" type="number" min={0} step={500} value={l.min} aria-label={`${l.label} minimum`}
                    onChange={(e) => onEdit(l.key, Math.max(0, Number(e.target.value)), Math.max(l.avg, Number(e.target.value)))} /></td>
                  <td className="num"><input className="amt" type="number" min={0} step={500} value={l.avg} aria-label={`${l.label} average`}
                    onChange={(e) => onEdit(l.key, Math.min(l.min, Math.max(0, Number(e.target.value))), Math.max(0, Number(e.target.value)))} /></td>
                  <td><button className="del" onClick={() => onRemove(l.key, !!l.custom)} aria-label={`Remove ${l.label}`} title="Remove this head">✕</button></td>
                </>
              ) : (
                <>
                  <td className="num">{inr(l.min)}</td>
                  <td className="num">{inr(l.avg)}</td>
                </>
              )}
            </tr>
          ))}
          {editing && (
            <tr className="addrow">
              <td><input placeholder="New head, e.g. Pet care" value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} /></td>
              <td className="num"><input className="amt" type="number" min={0} placeholder="Min" value={nMin} onChange={(e) => setNMin(e.target.value)} /></td>
              <td className="num"><input className="amt" type="number" min={0} placeholder="Avg" value={nAvg} onChange={(e) => setNAvg(e.target.value)} /></td>
              <td><button className="addbtn" onClick={add} aria-label="Add head" title="Add head">+</button></td>
            </tr>
          )}
        </tbody>
        <tfoot><tr><td>Total</td><td className="num">{inr(s.min)}</td><td className="num">{inr(s.avg)}</td>{editing && <td />}</tr></tfoot>
      </table>
      {extra}
    </div>
  );
}
