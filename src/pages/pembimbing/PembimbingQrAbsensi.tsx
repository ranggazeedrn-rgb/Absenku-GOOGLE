import { TopHeader } from '../../components/layout/TopHeader.js';
import { UnitQrManager } from '../../components/ui/UnitQrManager.js';

export function PembimbingQrAbsensi({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="QR Absensi Unit Kerja"
        subtitle="Buat, cetak, dan pantau log QR presensi unit penempatan mahasiswa bimbingan"
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5">
        <UnitQrManager />
      </main>
    </div>
  );
}
