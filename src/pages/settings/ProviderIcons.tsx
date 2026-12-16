type IconProps = { size?: number; className?: string };

export function GmailIcon({ size = 16, className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-hidden="true">
      <path fill="#4285F4" d="M1.6 20.4h3.9V11L0 6.9v11.9c0 .9.7 1.6 1.6 1.6z" />
      <path fill="#34A853" d="M18.5 20.4h3.9c.9 0 1.6-.7 1.6-1.6V6.9L18.5 11z" />
      <path fill="#FBBC04" d="M18.5 4.2V11L24 6.9V5.2c0-2-2.3-3.2-3.9-2z" />
      <path fill="#EA4335" d="M5.5 11V4.2L12 9.1l6.5-4.9V11L12 15.9z" />
      <path fill="#C5221F" d="M0 5.2v1.7L5.5 11V4.2l-1.6-1C2.3 2 0 3.2 0 5.2z" />
    </svg>
  );
}

export function GoogleCalendarIcon({ size = 16, className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-hidden="true">
      <path fill="#fff" d="M5.7 5.7h12.6v12.6H5.7z" />
      <path fill="#EA4335" d="M18.3 24 24 18.3h-5.7z" />
      <path fill="#FBBC04" d="M24 5.7h-5.7v12.6H24z" />
      <path fill="#34A853" d="M18.3 18.3H5.7V24h12.6z" />
      <path fill="#188038" d="M0 18.3v3.8C0 23.2.8 24 1.9 24h3.8v-5.7z" />
      <path fill="#1967D2" d="M24 5.7V1.9C24 .8 23.2 0 22.1 0h-3.8v5.7z" />
      <path fill="#4285F4" d="M18.3 0H1.9C.8 0 0 .8 0 1.9v16.4h5.7V5.7h12.6z" />
      <text x="12" y="15.3" textAnchor="middle" fontFamily="Arial, sans-serif" fontSize="9" fontWeight="700" fill="#4285F4">31</text>
    </svg>
  );
}

export function TikTokIcon({ size = 16, className }: IconProps) {
  const note = 'M15.2 5h-2.5v9.6a1.9 1.9 0 1 1-1.9-1.9c.2 0 .4 0 .6.1v-2.6a4.5 4.5 0 1 0 3.8 4.4V9.7c.9.6 2 1 3.2 1V8.2A3.2 3.2 0 0 1 15.2 5z';
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-hidden="true">
      <rect width="24" height="24" rx="6" fill="#010101" />
      <path fill="#25F4EE" d={note} transform="translate(-.6 -.5)" />
      <path fill="#FE2C55" d={note} transform="translate(.6 .5)" />
      <path fill="#fff" d={note} />
    </svg>
  );
}

export function LinkedInIcon({ size = 16, className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-hidden="true">
      <rect width="24" height="24" rx="4" fill="#0A66C2" />
      <path fill="#fff" d="M4 9.3h3.2V20H4zM5.6 4a1.9 1.9 0 1 1 0 3.7 1.9 1.9 0 0 1 0-3.7zM9.3 9.3h3.1v1.5c.5-.9 1.6-1.8 3.2-1.8 3.4 0 4.1 2.2 4.1 5.1V20h-3.2v-5.2c0-1.3 0-2.9-1.8-2.9s-2.1 1.4-2.1 2.8V20H9.3z" />
    </svg>
  );
}

export function YouTubeIcon({ size = 16, className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-hidden="true">
      <rect y="3.5" width="24" height="17" rx="5" fill="#F00" />
      <path fill="#fff" d="M9.7 8.4v7.2l6.2-3.6z" />
    </svg>
  );
}

export function PinterestIcon({ size = 16, className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="#E60023" />
      <path fill="#fff" d="M12.4 4.8c-4.4 0-6.7 2.9-6.7 5.9 0 1.4.8 3.2 2 3.7.2.1.3 0 .3-.1l.3-1.1c0-.1 0-.2-.1-.3-.4-.5-.7-1.3-.7-2.1 0-2 1.5-4 4.2-4 2.3 0 3.9 1.5 3.9 3.7 0 2.5-1.3 4.2-2.9 4.2-.9 0-1.6-.7-1.4-1.6.3-1.1.8-2.2.8-3 0-.7-.4-1.3-1.2-1.3-.9 0-1.7 1-1.7 2.2 0 .8.3 1.4.3 1.4l-1.1 4.7c-.3 1.3 0 3.1 0 3.3 0 .1.1.1.2.1.1-.1 1.2-1.5 1.6-2.9l.6-2.4c.3.6 1.2 1.1 2.2 1.1 2.9 0 4.9-2.6 4.9-6.1 0-2.7-2.3-5.4-5.5-5.4z" />
    </svg>
  );
}
