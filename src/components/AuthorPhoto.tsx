import { useState } from 'react';

/** Фото автора з фолбеком на ініціали — відсутній файл нічого не ламає. */
export function AuthorPhoto({
  name,
  photo,
  size = 40,
}: {
  name: string;
  photo?: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('');

  if (!photo || failed) {
    return (
      <span
        className="author-photo author-photo--fallback"
        style={{ width: size, height: size, fontSize: size * 0.38 }}
        title={name}
      >
        {initials}
      </span>
    );
  }
  return (
    <img
      className="author-photo"
      style={{ width: size, height: size }}
      src={photo}
      alt={name}
      title={name}
      onError={() => setFailed(true)}
    />
  );
}
