import { FloorHome } from '@/components/floor/home/FloorHome';
import s from '@/components/floor/home/Home.module.css';

/** `/`: the Floor Plan (`docs/architecture/floor-plan.md`). The server's part is the first paint; the game is read in the browser. */
export default function Home() {
  return <div className={s.page}><FloorHome /></div>;
}
