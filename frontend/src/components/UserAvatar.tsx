import { useState, useEffect } from 'react';

export default function UserAvatar({ url, name, className = 'h-9 w-9' }: { url?: string | null; name?: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  return <img className={`${className} shrink-0 rounded-full border border-slate-200 object-cover bg-slate-100`}
    alt={`Ảnh đại diện ${name || ''}`} src={!failed && url ? url : '/default-avatar.svg'}
    onError={() => setFailed(true)} />;
}
