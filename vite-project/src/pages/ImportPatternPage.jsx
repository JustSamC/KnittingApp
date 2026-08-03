import React, { useState, useRef } from 'react';
import { useApp } from '../context/AppContext';
import './ImportPatternPage.css';

const VERSION_LABELS = ['Easyflow', 'Compact', 'Pictures'];
const DIFFICULTIES = ['Beginner', 'Intermediate', 'Advanced'];
const YARN_WEIGHTS = ['Lace', 'Fingering', 'Sport', 'DK', 'Worsted', 'Aran', 'Bulky', 'Super Bulky'];

function detectVersion(name) {
  if (/easy\s*flow|easyflow|v3/i.test(name)) return 'Easyflow';
  if (/compact|v1/i.test(name)) return 'Compact';
  if (/pictures|photo|v2/i.test(name)) return 'Pictures';
  return null;
}

export default function ImportPatternPage() {
  const { handleClick, handleHover, setActiveTab, refreshPatterns, allPatterns } = useApp();

  // step: 'upload' | 'extracting' | 'review' | 'saving' | 'done'
  const [step, setStep] = useState('upload');
  const [files, setFiles] = useState([]);
  const [error, setError] = useState('');
  const [extracted, setExtracted] = useState(null); // { slug, metadata, images, pdfs }
  const [form, setForm] = useState(null);
  const [featuredIdx, setFeaturedIdx] = useState(0);
  const [savedTitle, setSavedTitle] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef(null);

  const importedPatterns = allPatterns.filter((p) => p.imported);

  /* ── File selection ─────────────────────────────────────────────── */
  const addFiles = (list) => {
    setError('');
    const pdfs = [...list].filter((f) => /\.pdf$/i.test(f.name));
    if (pdfs.length === 0) { setError('Please choose PDF files.'); return; }
    setFiles((current) => {
      const merged = [...current];
      for (const f of pdfs) {
        if (!merged.some((m) => m.name === f.name) && merged.length < 3) merged.push(f);
      }
      return merged;
    });
  };

  const removeFile = (name) => setFiles((c) => c.filter((f) => f.name !== name));

  /* ── Extraction ─────────────────────────────────────────────────── */
  const handleExtract = async () => {
    handleClick();
    if (files.length === 0) { setError('Upload at least one pattern PDF first.'); return; }
    setStep('extracting');
    setError('');
    try {
      const fd = new FormData();
      files.forEach((f) => fd.append('pdfs', f));
      const res = await fetch('/api/patterns/extract', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Extraction failed');
      setExtracted(data);
      setForm({
        ...data.metadata,
        priceAmount: '',
        materialsText: (data.metadata.materials || []).join('\n'),
        tagsText: (data.metadata.tags || []).join(', '),
      });
      setFeaturedIdx(0);
      setStep('review');
    } catch (err) {
      setError(err.message);
      setStep('upload');
    }
  };

  /* ── Save ───────────────────────────────────────────────────────── */
  const handleSave = async () => {
    handleClick();
    if (!form.title?.trim()) { setError('The pattern needs a title.'); return; }
    setStep('saving');
    setError('');
    try {
      const gallery = extracted.images || [];
      const featured = gallery[featuredIdx] || gallery[0] || null;
      const pattern = {
        title: form.title,
        description: form.description,
        designer: form.designer,
        category: form.category,
        difficulty: form.difficulty,
        yarnWeight: form.yarnWeight,
        yarnRequirements: form.yarnRequirements,
        needleSize: form.needleSize,
        estimatedTime: form.estimatedTime,
        finishedMeasurements: form.finishedMeasurements || {},
        priceAmount: form.priceAmount === '' ? null : Number(form.priceAmount),
        materials: form.materialsText.split('\n').map((l) => l.trim()).filter(Boolean),
        tags: form.tagsText.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean),
        featuredImage: featured,
        galleryImages: featured ? [featured, ...gallery.filter((g) => g !== featured)] : gallery,
        pdfVersions: extracted.pdfs || {},
        instructions: [],
      };
      const res = await fetch('/api/patterns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pattern, stagingToken: extracted.stagingToken }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed');
      setSavedTitle(data.pattern.title);
      refreshPatterns();
      setStep('done');
    } catch (err) {
      setError(err.message);
      setStep('review');
    }
  };

  /* ── Delete an imported pattern ─────────────────────────────────── */
  const handleDelete = async (id, title) => {
    handleClick();
    if (!window.confirm(`Remove "${title}" from the dashboard? This can't be undone.`)) return;
    try {
      const res = await fetch(`/api/patterns/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      refreshPatterns();
    } catch (err) {
      setError(err.message);
    }
  };

  const resetAll = () => {
    setFiles([]); setExtracted(null); setForm(null); setError('');
    setSavedTitle(''); setStep('upload');
  };

  const setField = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  /* ══ Render ══════════════════════════════════════════════════════ */
  return (
    <div className="import-page">
      <div className="import-page__header">
        <h1>Import Pattern</h1>
        <p className="import-page__subtitle">
          Upload your pattern PDFs and we'll read the details for you — review, tweak, and add it straight to the dashboard.
        </p>
      </div>

      {error && <div className="import-page__error">⚠ {error}</div>}

      {/* ── Step 1: Upload ───────────────────────────────────────── */}
      {(step === 'upload' || step === 'extracting') && (
        <section className="import-card">
          <h2>1 · Upload the pattern PDFs</h2>
          <p className="import-card__hint">
            Add up to three versions of the same pattern — <strong>Easyflow</strong>, <strong>Compact</strong> and{' '}
            <strong>Pictures</strong>. They're detected automatically from the filename.
          </p>

          <div
            className={`import-dropzone${dragOver ? ' import-dropzone--over' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); addFiles(e.dataTransfer.files); }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
          >
            <span className="import-dropzone__icon">📄</span>
            <p><strong>Drop PDFs here</strong> or click to browse</p>
            <p className="import-dropzone__sub">Up to 3 files · PDF only</p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              multiple
              hidden
              onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }}
            />
          </div>

          {files.length > 0 && (
            <ul className="import-filelist">
              {files.map((f) => {
                const v = detectVersion(f.name);
                return (
                  <li key={f.name} className="import-filelist__item">
                    <span className="import-filelist__name">📄 {f.name}</span>
                    <span className={`import-filelist__version${v ? '' : ' import-filelist__version--unknown'}`}>
                      {v || 'Version?'}
                    </span>
                    <button type="button" className="import-filelist__remove" onClick={() => removeFile(f.name)} aria-label={`Remove ${f.name}`}>
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="import-card__actions">
            <button
              type="button"
              className="button button--primary"
              onMouseEnter={handleHover}
              onClick={handleExtract}
              disabled={step === 'extracting' || files.length === 0}
            >
              {step === 'extracting' ? '⏳ Reading your PDFs…' : '✨ Extract Pattern Details'}
            </button>
          </div>
        </section>
      )}

      {/* ── Step 2: Review ───────────────────────────────────────── */}
      {(step === 'review' || step === 'saving') && form && (
        <section className="import-card">
          <h2>2 · Check the details</h2>
          <p className="import-card__hint">
            We've filled everything in from the PDFs — correct anything that doesn't look right before adding it.
          </p>

          <div className="import-form">
            <label className="import-field import-field--wide">
              <span>Title</span>
              <input type="text" value={form.title} onChange={setField('title')} />
            </label>

            <label className="import-field">
              <span>Designer</span>
              <input type="text" value={form.designer} onChange={setField('designer')} />
            </label>

            <label className="import-field">
              <span>Category</span>
              <input type="text" value={form.category} onChange={setField('category')} />
            </label>

            <label className="import-field">
              <span>Difficulty</span>
              <select value={form.difficulty} onChange={setField('difficulty')}>
                {DIFFICULTIES.map((d) => <option key={d}>{d}</option>)}
              </select>
            </label>

            <label className="import-field">
              <span>Yarn weight</span>
              <select value={form.yarnWeight || 'DK'} onChange={setField('yarnWeight')}>
                {YARN_WEIGHTS.map((w) => <option key={w}>{w}</option>)}
              </select>
            </label>

            <label className="import-field">
              <span>Needle size</span>
              <input type="text" value={form.needleSize} onChange={setField('needleSize')} placeholder="e.g. 4 mm" />
            </label>

            <label className="import-field">
              <span>Estimated time</span>
              <input type="text" value={form.estimatedTime} onChange={setField('estimatedTime')} placeholder="e.g. 3 hrs" />
            </label>

            <label className="import-field">
              <span>Price (£) — leave empty for Free</span>
              <input
                type="number" min="0" step="0.5" value={form.priceAmount}
                onChange={setField('priceAmount')} placeholder="Free"
              />
            </label>

            <label className="import-field import-field--wide">
              <span>Yarn requirements</span>
              <input type="text" value={form.yarnRequirements} onChange={setField('yarnRequirements')} />
            </label>

            <label className="import-field import-field--wide">
              <span>Description</span>
              <textarea rows={4} value={form.description} onChange={setField('description')} />
            </label>

            <label className="import-field import-field--wide">
              <span>Materials (one per line)</span>
              <textarea rows={5} value={form.materialsText} onChange={setField('materialsText')} />
            </label>

            <label className="import-field import-field--wide">
              <span>Tags (comma separated)</span>
              <input type="text" value={form.tagsText} onChange={setField('tagsText')} />
            </label>
          </div>

          {/* Cover image picker */}
          {extracted?.images?.length > 0 && (
            <div className="import-images">
              <p className="import-images__label">Cover photo — click to choose</p>
              <div className="import-images__grid">
                {extracted.images.map((src, i) => (
                  <button
                    key={src}
                    type="button"
                    className={`import-images__thumb${i === featuredIdx ? ' import-images__thumb--selected' : ''}`}
                    onClick={() => { handleClick(); setFeaturedIdx(i); }}
                  >
                    <img src={src} alt={`Extracted photo ${i + 1}`} />
                    {i === featuredIdx && <span className="import-images__badge">✓ Cover</span>}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* PDF versions detected */}
          {extracted?.pdfs && Object.keys(extracted.pdfs).length > 0 && (
            <div className="import-versions">
              <p className="import-versions__label">📄 PDF versions attached:</p>
              <div className="import-versions__chips">
                {VERSION_LABELS.filter((v) => extracted.pdfs[v]).map((v) => (
                  <span key={v} className="import-versions__chip">{v}</span>
                ))}
              </div>
            </div>
          )}

          <div className="import-card__actions">
            <button type="button" className="button button--secondary" onMouseEnter={handleHover}
              onClick={() => { handleClick(); resetAll(); }} disabled={step === 'saving'}>
              ← Start Over
            </button>
            <button type="button" className="button button--primary" onMouseEnter={handleHover}
              onClick={handleSave} disabled={step === 'saving'}>
              {step === 'saving' ? '⏳ Saving…' : '🧶 Add to Dashboard'}
            </button>
          </div>
        </section>
      )}

      {/* ── Step 3: Done ─────────────────────────────────────────── */}
      {step === 'done' && (
        <section className="import-card import-card--success">
          <div className="import-success">
            <span className="import-success__icon">🎉</span>
            <h2>"{savedTitle}" is live!</h2>
            <p>It's now on the Pattern Dashboard — searchable, filterable, and ready to favourite or buy.</p>
            <div className="import-card__actions">
              <button type="button" className="button button--primary" onMouseEnter={handleHover}
                onClick={() => { handleClick(); setActiveTab('pattern'); }}>
                View on Dashboard
              </button>
              <button type="button" className="button button--secondary" onMouseEnter={handleHover}
                onClick={() => { handleClick(); resetAll(); }}>
                Import Another
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ── Manage imported patterns ─────────────────────────────── */}
      {importedPatterns.length > 0 && step !== 'done' && (
        <section className="import-card">
          <h2>Imported patterns</h2>
          <ul className="import-managelist">
            {importedPatterns.map((p) => (
              <li key={p.id} className="import-managelist__item">
                {p.featuredImage && <img src={p.featuredImage} alt="" className="import-managelist__thumb" />}
                <div className="import-managelist__info">
                  <strong>{p.title}</strong>
                  <span>{p.category} · {p.difficulty} · {p.priceAmount ? `£${p.priceAmount.toFixed(2)}` : 'Free'}</span>
                </div>
                <button type="button" className="import-managelist__delete" onMouseEnter={handleHover}
                  onClick={() => handleDelete(p.id, p.title)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
