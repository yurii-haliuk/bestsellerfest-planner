import { useRef, useState } from 'react';
import { RATABLE_TOTAL } from '../program';
import { useStore } from '../store';
import { useTop20 } from '../top20';
import { PROFILE_LABEL } from '../types';
import { AuthorPhoto } from './AuthorPhoto';

export function SettingsView() {
  const { revealed, setRevealed, resetProfile, exportState, importState, ratings } = useStore();
  const { authors, photoStatus } = useTop20();
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const download = async () => {
    const filename = `bestsellerfest-plan-${new Date().toISOString().slice(0, 10)}.json`;
    const json = exportState();
    // В онлайн-версії (Artifact) прямі завантаження заблоковані —
    // йдемо через window.claude.downloads, якщо він є.
    const claudeDownloads = (window as any).claude?.downloads;
    if (claudeDownloads) {
      try {
        await claudeDownloads.save({ filename, data: json });
        setMsg('Файл збережено.');
      } catch (e: any) {
        if (e?.code !== 'declined') setMsg(`Не вдалося зберегти файл (${e?.code ?? 'помилка'}).`);
      }
      return;
    }
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const onImportFile = async (f: File | undefined) => {
    if (!f) return;
    const err = importState(await f.text());
    setMsg(err ?? 'Імпортовано. Оцінки та нотатки замінено даними з файлу.');
  };

  const found = authors.filter((a) => photoStatus.get(a.slug)).length;

  return (
    <div className="settings">
      <section>
        <h3>Стан</h3>
        <p>
          Юра: {Object.keys(ratings.yura).length} оцінок · Діма:{' '}
          {Object.keys(ratings.dima).length} оцінок · всього подій для оцінки: {RATABLE_TOTAL}
        </p>
        <label className="settings__toggle">
          <input
            type="checkbox"
            checked={revealed}
            onChange={(e) => setRevealed(e.target.checked)}
          />
          Оцінки розкрито (вимкнено = сліпий режим)
        </label>
      </section>

      <section>
        <h3>Експорт / імпорт</h3>
        <p>
          Страховка від очищення localStorage і спосіб перенести дані на інший ноут.
        </p>
        <div className="settings__row">
          <button className="btn" onClick={download}>
            Експортувати стан у JSON
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            Імпортувати з JSON…
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={(e) => onImportFile(e.target.files?.[0])}
          />
        </div>
        {msg && <p className="settings__msg">{msg}</p>}
      </section>

      <section>
        <h3>Скидання</h3>
        <div className="settings__row">
          {(['yura', 'dima'] as const).map((p) => (
            <button
              key={p}
              className="btn btn--danger"
              onClick={() => {
                if (confirm(`Стерти всі оцінки й нотатки профілю «${PROFILE_LABEL[p]}»?`))
                  resetProfile(p);
              }}
            >
              Скинути оцінки {PROFILE_LABEL[p === 'yura' ? 'yura' : 'dima']}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h3>
          Фото ТОП-20: знайдено {found} із {authors.length}
        </h3>
        <p>
          Файли кладуться в <code>public/assets/authors/&#123;slug&#125;.jpg</code> (400×400).
          Відсутнє фото нічого не блокує — показуються ініціали.
        </p>
        <div className="settings__photos">
          {authors.map((a) => (
            <div
              key={a.slug}
              className={`settings__photo ${photoStatus.get(a.slug) ? '' : 'is-missing'}`}
            >
              <AuthorPhoto name={a.name} photo={a.photo} size={48} />
              <span>{a.name}</span>
              <code>{a.slug}.jpg</code>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
