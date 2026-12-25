/** Зберегти згенерований файл на пристрій користувача. */
export function downloadFile(filename: string, content: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Safari встигає прочитати blob лише якщо відкликати посилання не одразу.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
