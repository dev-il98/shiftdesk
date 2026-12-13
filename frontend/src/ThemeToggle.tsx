import { useEffect, useState } from 'react';

type Choice = 'system' | 'light' | 'dark';

function apply(choice: Choice) {
  const root = document.documentElement;
  if (choice === 'system') root.removeAttribute('data-theme');
  else root.dataset.theme = choice;
  try {
    if (choice === 'system') localStorage.removeItem('theme');
    else localStorage.setItem('theme', choice);
  } catch { /* storage can be blocked; the choice still applies for this visit */ }
}

export function ThemeToggle() {
  const [choice, setChoice] = useState<Choice>(() => {
    try { return (localStorage.getItem('theme') as Choice) || 'system'; } catch { return 'system'; }
  });
  useEffect(() => apply(choice), [choice]);

  return (
    <div className="segmented" role="radiogroup" aria-label="Colour theme">
      {(['system', 'light', 'dark'] as const).map((c) => (
        <button key={c} role="radio" aria-checked={choice === c} className={choice === c ? 'on' : ''} onClick={() => setChoice(c)}>
          {c === 'system' ? 'Auto' : c === 'light' ? 'Light' : 'Dark'}
        </button>
      ))}
    </div>
  );
}
