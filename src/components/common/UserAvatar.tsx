import React from 'react';

interface UserAvatarProps {
  src?: string | null;
  name?: string;
  className?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  src,
  name = 'User',
  className = '',
  size = 'md'
}) => {
  const getInitials = (str: string) => {
    if (!str) return 'U';
    const parts = str.trim().split(' ').filter(Boolean);
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  };

  const sizeClasses = {
    sm: 'w-8 h-8 text-xs',
    md: 'w-10 h-10 text-sm',
    lg: 'w-14 h-14 text-base',
    xl: 'w-20 h-20 text-xl'
  };

  const currentSizeClass = sizeClasses[size] || sizeClasses.md;
  const initials = getInitials(name);

  if (src && src.trim() !== '' && !src.includes('unsplash')) {
    return (
      <img
        src={src}
        alt={name}
        className={`${currentSizeClass} rounded-full object-cover border-2 border-emerald-500/30 shadow-xs shrink-0 ${className}`}
        onError={(e) => {
          // If image load fails, hide image and show initials fallback
          e.currentTarget.style.display = 'none';
        }}
      />
    );
  }

  return (
    <div
      className={`${currentSizeClass} rounded-full bg-gradient-to-br from-emerald-700 via-emerald-800 to-teal-900 text-yellow-300 font-bold flex items-center justify-center border-2 border-emerald-500/40 shadow-xs shrink-0 select-none ${className}`}
    >
      {initials}
    </div>
  );
};
