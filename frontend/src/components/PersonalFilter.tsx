import { useEffect, useRef, useState } from 'react';
import { Button } from './ui';
export function PersonalFilter({
  people,
  selected,
  onChoose,
  onClose,
}: {
  people: [string, string][];
  selected: string;
  onChoose: (login: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(selected),
    ref = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <form
      id="for-me-picker"
      className="for-me-picker"
      aria-label="Remember your name"
      onSubmit={(e) => {
        e.preventDefault();
        if (people.some(([login]) => login === name)) onChoose(name);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <label htmlFor="remembered-name">
        Your name
        <select
          ref={ref}
          id="remembered-name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
        >
          <option value="">Choose your name</option>
          {people.map(([login, person]) => (
            <option value={login} key={login}>
              {person}
            </option>
          ))}
        </select>
      </label>
      <Button type="submit">Remember &amp; filter</Button>
      <Button className="text-button" onClick={onClose}>
        Cancel
      </Button>
      <p>Remembered in this browser. Filters collections where you’re leader or backup.</p>
    </form>
  );
}
