import { BrowserRouter, Route, Routes } from 'react-router-dom';

/**
 * Placeholder application route shell for the TDD foundation phase.
 * Feature routes and components will be implemented after test review.
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route
        path="*"
        element={
          <main className="p-6">
            <h1>Event Ticket Booking</h1>
          </main>
        }
      />
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}

export default App;
