import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import RoomApprovalPage from './pages/admin/RoomApprovalPage';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/admin/rooms/approval" replace />} />
        <Route path="/admin/rooms/approval" element={<RoomApprovalPage />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;