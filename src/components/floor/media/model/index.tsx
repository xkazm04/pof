'use client';

/** The 3D viewer, fetched the first time a model is opened; the plan, the rooms and pages without models never load it. */
import dynamic from 'next/dynamic';
import s from './model.module.css';

const ModelViewer = dynamic(() => import('./ModelViewer'), { ssr: false, loading: () => <div className={s.viewer}><div className={s.stage}><div className={s.wait} role="status"><span>Opening the model</span></div></div></div> });
export default ModelViewer;
export type { ModelViewerProps } from './ModelViewer';
