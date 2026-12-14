import { Inbox } from 'lucide-react';

function EmptyState({ icon: Icon = Inbox, title = 'Ничего не найдено', hint, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg bg-gray-50 px-6 py-10 text-center">
      <Icon className="h-10 w-10 text-gray-300" />
      <p className="mt-3 font-medium text-gray-800">{title}</p>
      {hint && <p className="mt-1 text-sm text-gray-500">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export default EmptyState;
