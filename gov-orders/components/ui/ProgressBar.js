export function TranslationProgress({ translations = {}, languages = [], compact = false }) {
  const langs = languages.length ? languages : Object.keys(translations);
  const total = langs.length;
  if (!total) return <span className="mut">No target languages</span>;

  let approved = 0;
  let pending = 0;
  let failed = 0;

  for (const l of langs) {
    const st = translations[l]?.status;
    if (st === 'approved') approved += 1;
    else if (st === 'failed') failed += 1;
    else pending += 1;
  }

  const pctOk = (approved / total) * 100;
  const pctPend = (pending / total) * 100;
  const pctFail = (failed / total) * 100;

  return (
    <div style={{ minWidth: compact ? 130 : 180 }}>
      <div className="row" style={{ justifyContent: 'space-between', gap: '0.5rem', marginBottom: 4 }}>
        <span className="num" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
          {approved}/{total} approved
        </span>
        {failed > 0 && (
          <span className="num" style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--red)' }}>
            {failed} failed
          </span>
        )}
      </div>
      <div className="progress-track" role="progressbar" aria-valuenow={Math.round(pctOk)} aria-valuemin={0} aria-valuemax={100}>
        {pctOk > 0 && <div className="progress-seg-ok" style={{ width: `${pctOk}%` }} />}
        {pctPend > 0 && <div className="progress-seg-pending" style={{ width: `${pctPend}%` }} />}
        {pctFail > 0 && <div className="progress-seg-fail" style={{ width: `${pctFail}%` }} />}
      </div>
    </div>
  );
}
