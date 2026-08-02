import { useRef, useState } from 'react';
import { useAuth } from '../auth';
import { RATABLE_TOTAL } from '../program';
import { useStore } from '../store';
import { useTop20 } from '../top20';
import { AuthorPhoto } from './AuthorPhoto';

export function SettingsView({ onNeedAuth }: { onNeedAuth: () => void }) {
  const auth = useAuth();
  const { myPlan, resetMyPlan, exportState, importState, syncStatus } = useStore();
  const { authors, photoStatus } = useTop20();
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [pwDraft, setPwDraft] = useState('');

  const download = async () => {
    const filename = `bestsellerfest-plan-${new Date().toISOString().slice(0, 10)}.json`;
    const json = exportState();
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
    setMsg(err ?? 'Імпортовано. Ваш план замінено даними з файлу.');
  };

  const found = authors.filter((a) => photoStatus.get(a.slug)).length;

  return (
    <div className="settings">
      <section>
        <h3>Акаунт</h3>
        {!auth.userId ? (
          <>
            <p>
              Ви користуєтесь анонімно — план живе лише в цьому браузері. З акаунтом він
              зберігається онлайн, відновлюється на будь-якому пристрої і відкриває групи.
            </p>
            <button className="btn btn--primary" onClick={onNeedAuth}>
              Увійти / зареєструватися
            </button>
          </>
        ) : (
          <>
            <p>
              {auth.email} ·{' '}
              <span className={`sync-badge sync-badge--${syncStatus}`}>
                {syncStatus === 'ok' ? 'план синхронізовано' : syncStatus === 'syncing' ? 'синхронізація…' : syncStatus === 'error' ? 'помилка синхронізації' : 'офлайн'}
              </span>
            </p>
            <div className="settings__row">
              <input
                className="text-input"
                value={nameDraft ?? auth.displayName}
                onChange={(e) => setNameDraft(e.target.value)}
                maxLength={40}
                placeholder="Ім’я"
              />
              <button
                className="btn"
                onClick={() => {
                  const n = (nameDraft ?? auth.displayName).trim();
                  if (n) auth.updateName(n).then(() => setMsg('Ім’я оновлено.'));
                }}
              >
                Зберегти ім’я
              </button>
              <button className="btn" onClick={() => auth.signOut()}>
                Вийти
              </button>
            </div>
            <div className="settings__row" style={{ marginTop: 8 }}>
              <input
                className="text-input"
                type="password"
                value={pwDraft}
                onChange={(e) => setPwDraft(e.target.value)}
                minLength={6}
                placeholder="Новий пароль"
              />
              <button
                className="btn"
                onClick={async () => {
                  if (pwDraft.length < 6) {
                    setMsg('Пароль закороткий (мінімум 6 символів).');
                    return;
                  }
                  const err = await auth.setNewPassword(pwDraft);
                  setMsg(err ?? 'Пароль змінено.');
                  if (!err) setPwDraft('');
                }}
              >
                Змінити пароль
              </button>
            </div>
          </>
        )}
      </section>

      <section>
        <h3>Мій план</h3>
        <p>
          Оцінено {Object.keys(myPlan.ratings).length} із {RATABLE_TOTAL} · нотаток:{' '}
          {Object.keys(myPlan.notes).length}
        </p>
        <div className="settings__row">
          <button className="btn" onClick={download}>
            Експортувати в JSON
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            Імпортувати з JSON…
          </button>
          <button
            className="btn btn--danger"
            onClick={() => {
              if (confirm('Стерти всі ваші оцінки й нотатки?')) resetMyPlan();
            }}
          >
            Скинути мій план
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
