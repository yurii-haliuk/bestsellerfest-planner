import { useRef, useState } from 'react';
import { MIN_PASSWORD, useAuth } from '../auth';
import { explain } from '../lib/api';
import { downloadFile } from '../lib/download';
import { humanDate } from '../lib/text';
import { useNav } from '../nav';
import { useStore } from '../store';

const SYNC_TEXT = {
  local: 'лише в цьому браузері',
  synced: 'план синхронізовано',
  pending: 'відправляємо зміни…',
  offline: 'немає зв’язку — зміни чекають',
  error: 'помилка синхронізації',
} as const;

export function SettingsView() {
  const auth = useAuth();
  const { program, go } = useNav();
  const {
    plan, resetPlan, exportPlan, importPlan, syncStatus, syncError, pending, syncNow,
    signOut, deleteAccount,
  } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [pwDraft, setPwDraft] = useState('');
  const { meta } = program;

  const onImportFile = async (f: File | undefined) => {
    if (!f) return;
    const err = importPlan(await f.text());
    setMsg(err ?? 'Імпортовано: оцінки з файлу влито у ваш план.');
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <div className="settings">
      <section>
        <h3>Акаунт</h3>
        {!auth.available ? (
          <p>Сервер синхронізації не підключено — план зберігається лише в цьому браузері.</p>
        ) : !auth.userId ? (
          <>
            <p>
              Ви користуєтесь без акаунта — план живе лише в цьому браузері. З акаунтом він
              зберігається онлайн, відновлюється на будь-якому пристрої і відкриває групи. Усе, що
              ви вже оцінили, перейде в акаунт.
            </p>
            <button className="btn btn--primary" onClick={() => go({ view: 'account' })}>
              Увійти / зареєструватися
            </button>
          </>
        ) : (
          <>
            <p>
              {auth.email} ·{' '}
              <span className={`sync-badge sync-badge--${syncStatus}`}>{SYNC_TEXT[syncStatus]}</span>
            </p>
            {(syncStatus === 'offline' || syncStatus === 'error') && (
              <p className="notice">
                {syncError} {pending > 0 && `Невідправлених змін: ${pending}.`}{' '}
                <button className="link-btn" onClick={syncNow}>
                  Спробувати ще раз
                </button>
              </p>
            )}
            <form
              className="settings__row"
              onSubmit={(ev) => {
                ev.preventDefault();
                const n = (nameDraft ?? auth.displayName).trim();
                if (!n) return;
                auth
                  .updateName(n)
                  .then(() => setMsg('Ім’я оновлено.'))
                  .catch((e) => setMsg(explain(e)));
              }}
            >
              <input
                className="text-input"
                value={nameDraft ?? auth.displayName}
                onChange={(e) => setNameDraft(e.target.value)}
                maxLength={40}
                placeholder="Ім’я"
                aria-label="Ім’я, яке бачить група"
              />
              <button className="btn">Зберегти ім’я</button>
            </form>
            <form
              className="settings__row settings__row--gap"
              onSubmit={async (ev) => {
                ev.preventDefault();
                if (pwDraft.length < MIN_PASSWORD) {
                  setMsg(`Пароль закороткий (мінімум ${MIN_PASSWORD} символів).`);
                  return;
                }
                const err = await auth.setNewPassword(pwDraft);
                setMsg(err ?? 'Пароль змінено.');
                if (!err) setPwDraft('');
              }}
            >
              <input
                className="text-input"
                type="password"
                value={pwDraft}
                onChange={(e) => setPwDraft(e.target.value)}
                minLength={MIN_PASSWORD}
                placeholder="Новий пароль"
                aria-label="Новий пароль"
                autoComplete="new-password"
              />
              <button className="btn">Змінити пароль</button>
            </form>
            <div className="settings__row settings__row--gap">
              <button
                className="btn"
                onClick={() => {
                  if (
                    pending > 0 &&
                    syncStatus !== 'synced' &&
                    !confirm(`Є ${pending} невідправлених змін. Спробуємо дослати їх перед виходом. Вийти?`)
                  )
                    return;
                  signOut();
                }}
              >
                Вийти
              </button>
              <button
                className="btn btn--danger"
                onClick={() => {
                  if (
                    confirm(
                      'Видалити акаунт назавжди? Зникнуть усі ваші плани й оцінки на сервері. Групи, де ви власник, перейдуть іншому учаснику; якщо ви там самі — зникнуть.',
                    )
                  )
                    deleteAccount().catch((e) => setMsg(explain(e)));
                }}
              >
                Видалити акаунт
              </button>
            </div>
          </>
        )}
      </section>

      <section>
        <h3>Мій план · {meta.title} {meta.edition}</h3>
        <p>
          Оцінено {Object.keys(plan.ratings).length} із {program.ratable.length} · нотаток:{' '}
          {Object.keys(plan.notes).length}
        </p>
        <div className="settings__row">
          <button
            className="btn"
            onClick={() =>
              downloadFile(
                `${meta.id}-plan-${new Date().toISOString().slice(0, 10)}.json`,
                exportPlan(),
                'application/json',
              )
            }
          >
            Зберегти копію (JSON)
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            Відновити з копії…
          </button>
          <button
            className="btn btn--danger"
            onClick={() => {
              if (confirm('Стерти всі ваші оцінки й нотатки для цієї події на всіх пристроях?')) {
                resetPlan();
                setMsg('План очищено.');
              }
            }}
          >
            Очистити мій план
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => onImportFile(e.target.files?.[0])}
          />
        </div>
        {msg && (
          <p className="settings__msg" role="status">
            {msg}
          </p>
        )}
      </section>

      <section>
        <h3>Про дані</h3>
        <p>
          {meta.official ? 'Офіційний' : 'Неофіційний'} планувальник: {meta.title} {meta.edition},{' '}
          {meta.venue}, {meta.city}. Програму взято з{' '}
          <a href={meta.sourceUrl} target="_blank" rel="noreferrer">
            сайту події
          </a>{' '}
          станом на {humanDate(meta.dataAsOf)}; пізніші зміни тут можуть бути не відображені — звіряйтеся з
          офіційною програмою.
        </p>
        <p>
          Час завершення подій джерело не публікує, тож тривалість розрахункова: до наступної події
          на сцені, але не довше {meta.durations.capMin} хв. Накладки в зведенні рахуються за цими
          оцінками.
        </p>
      </section>
    </div>
  );
}
