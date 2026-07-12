import { useState } from "react";
import { FactoryMap } from "@/components/FactoryMap";
import { LiveMonitoring } from "@/components/LiveMonitoring";
import { IncidentHistory } from "@/components/IncidentHistory";

type PageType = "map" | "monitoring" | "incidents";

function App() {
  const [currentPage, setCurrentPage] = useState<PageType>("map");
  const [selectedRoom, setSelectedRoom] = useState<{ id: string | number; name: string } | null>(
    null,
  );

  return (
    <div>
      {/* Navigation */}
      {currentPage !== "monitoring" && (
        <nav
          style={{
            background: "#1976D2",
            color: "white",
            padding: "15px 20px",
            display: "flex",
            gap: "20px",
          }}
        >
          <button
            onClick={() => setCurrentPage("map")}
            style={{
              background: currentPage === "map" ? "rgba(255,255,255,0.3)" : "transparent",
              color: "white",
              border: "none",
              padding: "8px 16px",
              cursor: "pointer",
              fontWeight: "bold",
            }}
          >
            🏭 Factory Map
          </button>
          <button
            onClick={() => setCurrentPage("incidents")}
            style={{
              background: currentPage === "incidents" ? "rgba(255,255,255,0.3)" : "transparent",
              color: "white",
              border: "none",
              padding: "8px 16px",
              cursor: "pointer",
              fontWeight: "bold",
            }}
          >
            📋 Incidents
          </button>
        </nav>
      )}

      {/* Page Content */}
      {currentPage === "map" && (
        <FactoryMap
          onRoomSelect={(roomId) => {
            const rooms = [
              { id: "gate", name: "Main Gate" },
              { id: "office", name: "Administration Office" },
              { id: "prod-a", name: "Production Line A" },
              { id: "prod-b", name: "Production Line B" },
              { id: "warehouse", name: "Raw Material Warehouse" },
              { id: "electrical", name: "Electrical Control Room" },
              { id: "loading", name: "Loading Dock" },
              { id: "chemical", name: "Chemical Storage" },
              { id: "generator", name: "Generator Room" },
            ];
            // Match camera ID dynamically (as string or number)
            const room = rooms.find((r) => String(r.id) === String(roomId));
            if (room) {
              setSelectedRoom(room);
              setCurrentPage("monitoring");
            } else {
              // Handle numeric database camera fallback
              setSelectedRoom({ id: roomId, name: `Room ${roomId}` });
              setCurrentPage("monitoring");
            }
          }}
        />
      )}
      {currentPage === "monitoring" && selectedRoom && (
        <LiveMonitoring
          roomId={selectedRoom.id}
          roomName={selectedRoom.name}
          onBack={() => setCurrentPage("map")}
        />
      )}
      {currentPage === "incidents" && <IncidentHistory />}
    </div>
  );
}

export default App;
