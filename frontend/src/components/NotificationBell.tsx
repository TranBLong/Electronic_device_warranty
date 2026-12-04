import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { api } from '../api/client';

interface NotificationBellProps {
  onClick: () => void;
}

export default function NotificationBell({
  onClick,
}: NotificationBellProps) {
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let mounted = true;

    const loadUnreadCount = async () => {
      try {
        const { data } = await api.get(
          '/api/notifications/unread-count'
        );

        if (mounted) {
          setUnreadCount(
            Number(data?.count ?? data?.Count ?? 0)
          );
        }
      } catch (error) {
        console.error(
          'Không thể tải số thông báo chưa đọc:',
          error
        );
      }
    };

    // Tải ngay khi component được khởi tạo
    loadUnreadCount();

    // Kiểm tra lại mỗi 30 giây
    const intervalId = window.setInterval(
      loadUnreadCount,
      30000
    );

    // Tải lại khi người dùng quay lại tab
    const handleFocus = () => {
      loadUnreadCount();
    };

    window.addEventListener('focus', handleFocus);

    return () => {
      mounted = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  return (
    <button
      type="button"
      onClick={onClick}
      title="Thông báo"
      aria-label={`Thông báo, ${unreadCount} chưa đọc`}
      className="relative p-2 rounded-xl hover:bg-slate-100 text-slate-500"
    >
      <Bell size={18} />

      {unreadCount > 0 && (
        <span
          className="
            absolute -top-1 -right-1
            min-w-5 h-5 px-1
            flex items-center justify-center
            rounded-full
            bg-red-500 text-white
            text-[10px] font-bold
            border-2 border-white
          "
        >
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </button>
  );
}