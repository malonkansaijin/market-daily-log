"use client";

import React, { useMemo, useState, useCallback, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Download, Upload, Table as TableIcon, RefreshCw } from "lucide-react";
import Papa from "papaparse";

/*************************
 * Utils (null-safe)     *
 *************************/
const num = (v: any): number | null => {
  if (v === null || v === undefined) return null;
  let s = String(v).trim();
  if (!s) return null;
  s = s
    .replace(/,/g, "")
    .replace(/％/g, "%")
    .replace(/[＋﹢]/g, "+")
    .replace(/[－﹣−–]/g, "-");
  if (s.startsWith("±")) s = s.slice(1);
  let mult = 1;
  if (/k$/i.test(s)) { mult = 1e3; s = s.slice(0, -1); }
  if (/m$/i.test(s)) { mult = 1e6; s = s.slice(0, -1); }
  if (/b$/i.test(s)) { mult = 1e9; s = s.slice(0, -1); }
  s = s.replace(/%$/, "");
  const f = Number(s);
  return Number.isFinite(f) ? f * mult : null;
};


const toDate = (v: any): string | null => {
  if (v == null) return null;
  let s = String(v).trim();
  if (!s) return null;

  const format = (date: Date) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  const fromParts = (year: number, month: number, day: number) => {
    const dt = new Date(year, month - 1, day);
    if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) return null;
    return format(dt);
  };

  const normalized = s
    .replace(/[年月]/g, "-")
    .replace(/[日.,]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/--+/g, "-")
    .replace(/^-|-$/g, "");

  const parts = normalized.split(/[-/]/).map((p) => p.trim()).filter(Boolean);
  if (parts.length === 3) {
    const [rawA, rawB, rawC] = parts;
    const a = Number(rawA);
    const b = Number(rawB);
    let c = Number(rawC);

    if (rawA.length === 4) {
      const out = fromParts(a, b, c);
      if (out) return out;
    } else if (rawC.length === 4) {
      if (c < 100) c += 2000;
      const preferDMY = /-/.test(s) && !/\//.test(s);
      const preferMDY = /\//.test(s) && !/-/.test(s);
      const aValidMonth = a >= 1 && a <= 12;
      const bValidMonth = b >= 1 && b <= 12;
      const aValidDay = a >= 1 && a <= 31;
      const bValidDay = b >= 1 && b <= 31;

      const attempts: Array<() => string | null> = [];
      const pushDMY = () => attempts.push(() => (bValidMonth && aValidDay) ? fromParts(c, b, a) : null);
      const pushMDY = () => attempts.push(() => (aValidMonth && bValidDay) ? fromParts(c, a, b) : null);

      if (preferDMY) {
        pushDMY();
        pushMDY();
      } else if (preferMDY) {
        pushMDY();
        pushDMY();
      } else if (!bValidMonth && aValidMonth) {
        pushMDY();
        pushDMY();
      } else {
        pushDMY();
        pushMDY();
      }

      for (const fn of attempts) {
        const out = fn();
        if (out) return out;
      }
    }
  }

  const direct = new Date(s);
  if (!Number.isNaN(direct.getTime())) {
    return format(direct);
  }

  return null;
};


function sma(arr: (number | null)[], n: number): (number | null)[] {
  const out: (number | null)[] = [];
  let sum = 0; let cnt = 0; const q: (number | null)[] = [];
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    q.push(v);
    if (v != null) { sum += v; cnt++; }
    if (q.length > n) {
      const x = q.shift();
      if (x != null) { sum -= x; cnt--; }
    }
    out.push(cnt > 0 ? sum / cnt : null);
  }
  return out;
}

const safeStr = (v: any) => (v == null ? "" : String(v));
const cmp = (a: any, b: any) => safeStr(a).localeCompare(safeStr(b));

/*************************
 * CSV normalize          *
 *************************/
const guessCol = (cols: string[], keywords: string[]): string | null => {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  const nc = cols.map(c => ({ raw: c, n: norm(c) }));
  for (const k of keywords) {
    const nk = norm(k);
    const hit = nc.find(c => c.n.includes(nk));
    if (hit) return hit.raw;
  }
  return null;
};

function normalizeRows(rows: any[], label: string) {
  if (!rows.length) return [] as any[];
  const cols = Object.keys(rows[0] || {});
  const dateCol  = guessCol(cols, ["Date", "日付", "日時"]) || cols[0];
  const openCol  = guessCol(cols, ["Open", "始値"]);
  const highCol  = guessCol(cols, ["High", "高値"]);
  const lowCol   = guessCol(cols, ["Low", "安値"]);
  const closeCol = guessCol(cols, ["Close", "Price", "終値", "価格"]) || cols[1];
  const volCol   = guessCol(cols, ["Vol", "Volume", "出来高"]);
  const chgCol   = guessCol(cols, ["Change%", "Change %", "変化%", "前日比", "Change"]);

  return rows.map((r) => ({
    Date: toDate(r[dateCol]),
    Index: label,
    Open:  openCol  ? num(r[openCol])  : null,
    High:  highCol  ? num(r[highCol])  : null,
    Low:   lowCol   ? num(r[lowCol])   : null,
    Close: closeCol ? num(r[closeCol]) : null,
    Volume:volCol   ? num(r[volCol])   : null,
    ChangePct: chgCol ? num(r[chgCol]) : null,
  })).filter(x => x.Date != null);
}

/*************************
 * Constants / styles     *
 *************************/
const FILTER_START = "2025-09-26"; // inclusive
const FILTER_END   = "2025-10-26"; // inclusive
const HEADERS = [
  "日付",
  "指数（TOPIX/イコールウェイト/日経225/他)",
  "前日比(%)",
  "出来高（↑/↓/=）",
  "終値の位置（上/中/下)",
  "20日線の上/下",
  "50日線の上/下",
  "200日線の上/下",
  "50日線の傾き（↑/→/↓)",
  "200日線の傾き（↑/→/↓)",
  "FTD（Y/N)",
  "DD（Y/N)",
  "DD累計(直近5週)",
  "現在レジーム（Uptrend/Under Pressure/Correction/Attempted Rally)",
  "始値",
  "高値",
  "安値",
  "終値",
  "出来高（数値)"
] as const;

const inRange = (d?: string | null) => !!d && d >= FILTER_START && d <= FILTER_END;

const arrowUpRegex = /^[↑⇑⇧↗⤴]/;
const arrowDownRegex = /^[↓⇓⇩↘⤵]/;

const toneOf = (val: any): "pos" | "neg" | null => {
  if (val === null || val === undefined) return null;
  const raw = String(val).trim();
  if (!raw) return null;
  if (raw === "上") return "pos";
  if (raw === "下") return "neg";
  if (arrowUpRegex.test(raw)) return "pos";
  if (arrowDownRegex.test(raw)) return "neg";
  const normalized = raw.replace(/[＋﹢]/g, "+").replace(/[－﹣−–]/g, "-");
  if (raw.startsWith("±")) return "pos";
  if (normalized.startsWith("+")) return "pos";
  if (normalized.startsWith("-")) return "neg";
  const numeric = num(normalized.replace(/^±/, ""));
  if (typeof numeric === "number") return numeric > 0 ? "pos" : numeric < 0 ? "neg" : null;
  return null;
};

const colorClass = (val: any) => {
  const tone = toneOf(val);
  if (tone === "pos") return "text-red-600";
  if (tone === "neg") return "text-green-600";
  return "";
};

const colorStyle = (val: any): { color: string } | undefined => {
  const tone = toneOf(val);
  if (tone === "pos") return { color: "#dc2626" };
  if (tone === "neg") return { color: "#15803d" };
  return undefined;
};

const excelBorder = {
  top: { style: "thin", color: { rgb: "FF000000" } },
  bottom: { style: "thin", color: { rgb: "FF000000" } },
  left: { style: "thin", color: { rgb: "FF000000" } },
  right: { style: "thin", color: { rgb: "FF000000" } },
};

/*************************
 * Component              *
 *************************/
export default function MarketDailyLogCanvas() {
  const [topixRows, setTopixRows] = useState<any[]>([]);
  const [nikkeiRows, setNikkeiRows] = useState<any[]>([]);
  const [ewjeRows, setEwjeRows] = useState<any[]>([]);

  const parseFile = useCallback((file: File, label: string, setter: (rows:any[])=>void) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (res) => setter(normalizeRows(res.data as any[], label)),
      error: (e) => { console.error(e); alert(`CSVの読み込みに失敗しました: ${file.name}`); }
    });
  }, []);

  const combined = useMemo(() => {
    const rows = [...topixRows, ...nikkeiRows, ...ewjeRows];
    return rows.slice().sort((a, b) => {
      const dcmp = cmp(a?.Date, b?.Date);
      if (dcmp !== 0) return dcmp;
      return cmp(a?.Index, b?.Index);
    });
  }, [topixRows, nikkeiRows, ewjeRows]);

  const enriched = useMemo(() => {
    const byIndex: Record<string, any[]> = {};
    for (const r of combined) {
      const key = safeStr(r?.Index);
      if (!byIndex[key]) byIndex[key] = [];
      byIndex[key].push(r);
    }
    const out: any[] = [];

    for (const k of Object.keys(byIndex)) {
      const arr = byIndex[k];
      const closes = arr.map(r => r.Close ?? null);
      const sma20 = sma(closes, 20);
      const sma50 = sma(closes, 50);
      const sma200 = sma(closes, 200);

      for (let i = 0; i < arr.length; i++) {
        const r = arr[i];

        // 出来高矢印（直前の有効値と比較）
        let prevVol: number | null = null;
        for (let p = i - 1; p >= 0; p--) { if (arr[p].Volume != null) { prevVol = arr[p].Volume; break; } }
        const volArrow = r.Volume == null
          ? ""
          : (prevVol == null ? "=" : (r.Volume > prevVol ? "↑" : (r.Volume < prevVol ? "↓" : "=")));

        // 傾き
        const s50 = (i>0 && sma50[i]!=null && sma50[i-1]!=null)
          ? ((sma50[i] as number) > (sma50[i-1] as number) ? "↑" : ((sma50[i] as number) < (sma50[i-1] as number) ? "↓" : "→"))
          : "→";
        const s200 = (i>0 && sma200[i]!=null && sma200[i-1]!=null)
          ? ((sma200[i] as number) > (sma200[i-1] as number) ? "↑" : ((sma200[i] as number) < (sma200[i-1] as number) ? "↓" : "→"))
          : "→";

        // 終値の位置（上/中/下）
        let closePos = "";
        if (r.Close!=null && r.High!=null && r.Low!=null) {
          const range = r.High - r.Low;
          if (range !== 0) {
            const ratio = (r.Close - r.Low) / range;
            closePos = ratio >= 0.6 ? "上" : (ratio <= 0.4 ? "下" : "中");
          }
        }

        const dd = (r.ChangePct != null && r.ChangePct <= -0.2 && volArrow === "↑") ? "Y" : "";

        out.push({
          ...r,
          SMA20: sma20[i], SMA50: sma50[i], SMA200: sma200[i],
          pos20: (r.Close!=null && sma20[i]!=null) ? (r.Close >= (sma20[i] as number) ? "上" : "下") : "",
          pos50: (r.Close!=null && sma50[i]!=null) ? (r.Close >= (sma50[i] as number) ? "上" : "下") : "",
          pos200:(r.Close!=null && sma200[i]!=null) ? (r.Close >= (sma200[i] as number) ? "上" : "下") : "",
          slope50: s50, slope200: s200,
          volArrow, closePos, dd,
        });
      }
    }

    return out.slice().sort((a, b) => {
      const dcmp = cmp(a?.Date, b?.Date);
      if (dcmp !== 0) return dcmp;
      return cmp(a?.Index, b?.Index);
    });
  }, [combined]);

  const toTemplateRows = useMemo(() => {
    const filtered = enriched.filter(r => inRange(r.Date));
    return filtered.map(r => ({
      日付: r.Date,
      "指数（TOPIX/イコールウェイト/日経225/他)": r.Index,
      "前日比(%)": r.ChangePct ?? "",
      "出来高（↑/↓/=）": r.volArrow ?? "",
      "終値の位置（上/中/下)": r.closePos ?? "",
      "20日線の上/下": r.pos20 ?? "",
      "50日線の上/下": r.pos50 ?? "",
      "200日線の上/下": r.pos200 ?? "",
      "50日線の傾き（↑/→/↓)": r.slope50 ?? "",
      "200日線の傾き（↑/→/↓)": r.slope200 ?? "",
      "FTD（Y/N)": "",
      "DD（Y/N)": r.dd ?? "",
      "DD累計(直近5週)": "",
      "現在レジーム（Uptrend/Under Pressure/Correction/Attempted Rally)": "",
      始値: r.Open ?? "",
      高値: r.High ?? "",
      安値: r.Low ?? "",
      終値: r.Close ?? "",
      "出来高（数値)": r.Volume ?? "",
    }));
  }, [enriched]);

  const rowCount = toTemplateRows.length;

  /*************************
   * Downloads             *
   *************************/
  const filename = `market_daily_log_filled_${new Date().toISOString().slice(0,10)}.csv`;
  const [dlUrl, setDlUrl] = useState<string>("");
  useEffect(() => {
    if (!rowCount) { setDlUrl(""); return; }
    const csv = Papa.unparse(toTemplateRows);
    const bom = "\uFEFF";
    try {
      const blob = new Blob([bom + csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      setDlUrl(url);
      return () => { URL.revokeObjectURL(url); };
    } catch {
      const dataUri = "data:text/csv;charset=utf-8," + encodeURIComponent(bom + csv);
      setDlUrl(dataUri);
      return () => {};
    }
  }, [rowCount, toTemplateRows]);

  const downloadCSV = () => {
    if (!rowCount) { alert("期間やCSVの内容を確認してください（該当行が0件です）。"); return; }
    try {
      const a = document.createElement("a"); a.href = dlUrl; a.download = filename; document.body.appendChild(a); a.click(); document.body.removeChild(a);
    } catch (e) { console.error(e); alert("ダウンロードリンクが開けませんでした。右クリック→“リンク先を保存”をお試しください。"); }
  };

  // Excel（色付き）
  const excelFontColor = (val: any): string | undefined => {
    const tone = toneOf(val);
    if (tone === "pos") return "FFFF0000"; // red
    if (tone === "neg") return "FF00AA00"; // green
    return undefined;
  };

  const downloadXLSX = async () => {
    if (!rowCount) { alert("期間やCSVの内容を確認してください（該当行が0件です）。"); return; }
    // 動的インポート（CJS/ESM どちらでも動くように default フォールバック）
    let XLSX: any;
    try {
      const mod: any = await import("xlsx-js-style");
      XLSX = mod?.default ?? mod;
    } catch (e) {
      console.error("xlsx-js-style の読み込みに失敗", e);
      alert("Excel生成用ライブラリの読み込みに失敗しました。ネットワーク状況かブラウザ拡張を確認してください。");
      return;
    }

    const data = toTemplateRows.map((r) => HEADERS.map((h) => (r as any)[h]));
    const aoa = [HEADERS.slice(), ...data];
    const ws: any = XLSX.utils.aoa_to_sheet(aoa);

    const applyExcelStyle = (cell: any, options: { color?: string; bold?: boolean } = {}) => {
      if (!cell) return;
      cell.s = cell.s ?? {};
      cell.s.border = excelBorder;
      if (options.bold) {
        cell.s.font = { ...(cell.s.font ?? {}), bold: true };
      }
      if (options.color) {
        cell.s.font = { ...(cell.s.font ?? {}), color: { rgb: options.color } };
      }
    };

    // スタイル（赤/緑 & ヘッダ太字）
    for (let R = 1; R < aoa.length; R++) {
      for (let C = 0; C < HEADERS.length; C++) {
        const addr = XLSX.utils.encode_cell({ r: R, c: C });
        const cell = ws[addr];
        const color = excelFontColor(aoa[R][C]) ?? undefined;
        applyExcelStyle(cell, { color });
      }
    }
    for (let C = 0; C < HEADERS.length; C++) {
      const addr = XLSX.utils.encode_cell({ r: 0, c: C });
      const cell = ws[addr];
      applyExcelStyle(cell, { bold: true });
    }
    ws["!cols"] = HEADERS.map((h: any, i: number) => ({ wch: Math.min(Math.max(String(h).length + 2, ...data.map(row => String(row[i] ?? "").length)), 40) }));
    ws["!freeze"] = { xSplit: 0, ySplit: 1 };

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Daily Log");
    XLSX.writeFile(wb, `market_daily_log_filled_${new Date().toISOString().slice(0,10)}.xlsx`);
  };

  const clearAll = () => { setTopixRows([]); setNikkeiRows([]); setEwjeRows([]); };

  /*************************
   * Tiny tests (keep + add)*
   *************************/
  useEffect(() => {
    try {
      console.assert(num("1.5k") === 1500, "num k-suffix");
      console.assert(toDate("2025/10/01") === "2025-10-01", "toDate normalize");
      const _s = sma([1,2,3], 2); console.assert(Math.abs((_s[2] ?? 0) - 2.5) < 1e-9, "sma last value");
      console.assert(colorClass("+1") === "text-red-600" && colorClass("-1") === "text-green-600", "colorClass sign");
      console.assert(toDate("invalid") === null, "toDate invalid -> null");
      // added tests
      console.assert(cmp(undefined, "2025-01-01") < 0, "cmp null safety");
      console.assert(inRange("2025-10-01") === true && inRange("2025-11-01") === false, "inRange bounds");
      // normalizeRows 空・不完全列の防御
      console.assert(Array.isArray(normalizeRows([], "TOPIX")) && normalizeRows([], "TOPIX").length === 0, "normalizeRows empty");
      const mockRows: any[] = [{ A: "2025-10-01", B: "100" }];
      const mock = normalizeRows(mockRows, "IDX");
      console.assert(mock.length === 1 && mock[0].Date === "2025-10-01", "normalizeRows minimal");
    } catch {}
  }, []);

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-2xl font-bold mb-2">マーケット日次ログ（CSV取込 → 自動集計）</h1>
      <p className="text-sm text-muted-foreground">TOPIX／イコールウェイト（EWJE）／日経225 のヒストリカルCSVを取り込み、テンプレ形式の表を自動生成します。</p>
      <div className="text-xs md:text-sm text-muted-foreground flex flex-wrap items-center gap-2">
        <span className="font-medium text-foreground/80">指数情報取得先:</span>
        <a href="https://www.investing.com/indices/topix-historical-data" target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2 decoration-dotted">
          TOPIX
        </a>
        <a href="https://www.investing.com/indices/japan-ni225-historical-data" target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2 decoration-dotted">
          日経225
        </a>
        <a href="https://ca.investing.com/etfs/ishares-msci-japan-historical-data" target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2 decoration-dotted">
          iShares MSCI Japan (EWJE)
        </a>
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <Card className="shadow"><CardContent className="p-4 space-y-2">
          <div className="font-semibold flex items-center gap-2"><Upload className="w-4 h-4"/> TOPIX CSV</div>
          <Input type="file" accept=".csv" onChange={(e)=>{ const f=e.target.files?.[0]; if(!f) return; parseFile(f,"TOPIX",setTopixRows); }}/>
        </CardContent></Card>
        <Card className="shadow"><CardContent className="p-4 space-y-2">
          <div className="font-semibold flex items-center gap-2"><Upload className="w-4 h-4"/> イコールウェイト（EWJE）CSV</div>
          <Input type="file" accept=".csv" onChange={(e)=>{ const f=e.target.files?.[0]; if(!f) return; parseFile(f,"イコールウェイト",setEwjeRows); }}/>
        </CardContent></Card>
        <Card className="shadow"><CardContent className="p-4 space-y-2">
          <div className="font-semibold flex items-center gap-2"><Upload className="w-4 h-4"/> 日経225 CSV</div>
          <Input type="file" accept=".csv" onChange={(e)=>{ const f=e.target.files?.[0]; if(!f) return; parseFile(f,"日経225",setNikkeiRows); }}/>
        </CardContent></Card>
      </div>

      <div className="flex gap-2 items-center">
        {dlUrl ? (
          <a href={dlUrl} download={filename} target={dlUrl.startsWith("data:") ? "_blank" : undefined} rel="noopener noreferrer">
            <Button className="gap-2" disabled={!rowCount}>
              <Download className="w-4 h-4"/> CSVダウンロード（{rowCount}行）
            </Button>
          </a>
        ) : (
          <Button onClick={downloadCSV} className="gap-2" disabled={!rowCount}>
            <Download className="w-4 h-4"/> CSVダウンロード（{rowCount}行）
          </Button>
        )}
        <Button variant="outline" onClick={downloadXLSX} className="gap-2" disabled={!rowCount}>
          <Download className="w-4 h-4"/> Excel(.xlsx) ダウンロード
        </Button>
        <Button variant="outline" onClick={clearAll} className="gap-2"><RefreshCw className="w-4 h-4"/> クリア</Button>
        {dlUrl && <span className="text-xs text-muted-foreground">CSVは色を保持できません。色付き保存は『Excel(.xlsx)』を使ってください。</span>}
      </div>

      <Card className="shadow"><CardContent className="p-4">
        <div className="flex items-center gap-2 mb-3"><TableIcon className="w-4 h-4"/> 出力プレビュー（期間：{FILTER_START}〜{FILTER_END}）</div>
        <div className="overflow-auto rounded-lg border border-black">
          <table className="min-w-[1200px] w-full text-sm border-collapse border border-black">
            <thead className="bg-muted/50">
              <tr>
                {HEADERS.map(h => (<th key={h} className="px-3 py-2 text-left whitespace-nowrap border border-black">{h}</th>))}
              </tr>
            </thead>
            <tbody>
              {toTemplateRows.slice(-150).map((r, i) => (
                <tr key={i} className="border-b border-black">
                  {HEADERS.map((h, j) => {
                    const cellValue = (r as any)[h];
                    return (
                      <td
                        key={j}
                        className={`px-3 py-1 whitespace-nowrap border border-black ${colorClass(cellValue)}`}
                        style={colorStyle(cellValue)}
                      >
                        {cellValue as any}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground mt-2">※ 直近150行を表示。すべての行はCSV/Excelに含まれます。</p>
      </CardContent></Card>
    </div>
  );
}
