import { Link } from 'react-router-dom';
import logo from '@/assets/images/logo.webp';

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2" aria-label="Zolo Packing home">
      <img src={logo} alt="" width={36} height={36} className="size-9 rounded-xl bg-white" />
      <span className="text-lg font-bold tracking-tight">Zolo</span>
    </Link>
  );
}
