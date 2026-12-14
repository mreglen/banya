function Card({ title, actions, className = '', padded = true, children }) {
  return (
    <div className={`rounded-xl bg-white shadow-sm ring-1 ring-gray-100 ${className}`}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
          <h2 className="text-lg font-bold text-gray-900">{title}</h2>
          {actions}
        </div>
      )}
      <div className={padded ? 'p-4' : ''}>{children}</div>
    </div>
  );
}

export default Card;
