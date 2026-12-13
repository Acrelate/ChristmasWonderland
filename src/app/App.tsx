import { HashRouter, Navigate, Route, Routes } from 'react-router';
import GalleryPage from '@/pages/GalleryPage';
import SceneRoutePage from '@/pages/SceneRoutePage';

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<SceneRoutePage />} />
        <Route path="/gallery" element={<GalleryPage />} />
        <Route path="/scenes/:sceneId" element={<SceneRoutePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
