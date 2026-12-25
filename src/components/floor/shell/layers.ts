/** The shell's parts, each behind its boundary (`./held`): a throw takes that part, never the page. */
import PlanSurface from '../plan/PlanView';
import RoomSurface from '../rooms/RoomPage';
import LoreSurface from '../lore/LoreBoard';
import RecordSurface from '../l2/L2Page';
import HallSurface from '../hall/HallApp';
import { FindDialog as FindSurface } from '../find/FindDialog';
import { AddMenu as AddSurface } from '../thoughts/AddMenu';
import { Header as HeaderSurface } from './Header';
import { Footer as FooterSurface } from './Footer';
import { KeysDialog as KeysSurface } from './KeysDialog';
import { ProposeMenu as ProposeSurface } from './ProposeMenu';
import { ThisPoofDialog as ThisPoofSurface } from './devices/ThisPoofDialog';
import { closing, held, heldBar } from './held';

export const PlanView = held('The plan', PlanSurface);
export const RoomPage = held('This room', RoomSurface);
export const LoreBoard = held('The lore', LoreSurface);
export const L2Page = held('This record', RecordSurface);
export const HallApp = held('The Hall', HallSurface);
export const Header = heldBar('The top bar', HeaderSurface);
export const Footer = heldBar('The bottom bar', FooterSurface);
export const FindDialog = closing(FindSurface);
export const AddMenu = closing(AddSurface);
export const KeysDialog = closing(KeysSurface);
export const ProposeMenu = closing(ProposeSurface);
export const ThisPoofDialog = closing(ThisPoofSurface);
