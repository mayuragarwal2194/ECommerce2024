import React from 'react';
import { Link } from 'react-router-dom';

const UNSAFE_URL_SCHEME = /^\s*(javascript|vbscript|data|file|blob|about):/i;

const hasControlOrBackslash = (value) => {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f || code === 0x5c) {
      return true;
    }
  }
  return false;
};

export const sanitizeNavUrl = (value) => {
  if (typeof value !== 'string') {
    return { safe: false, type: 'invalid', href: '' };
  }

  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 1024) {
    return { safe: false, type: 'invalid', href: '' };
  }

  if (hasControlOrBackslash(trimmed) || UNSAFE_URL_SCHEME.test(trimmed)) {
    return { safe: false, type: 'invalid', href: '' };
  }

  if (trimmed.startsWith('#')) {
    if (/\s/.test(trimmed)) {
      return { safe: false, type: 'invalid', href: '' };
    }
    return { safe: true, type: 'anchor', href: trimmed };
  }

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) {
      return { safe: false, type: 'invalid', href: '' };
    }
    return { safe: true, type: 'internal', href: trimmed };
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        Boolean(parsed.hostname) &&
        !parsed.username &&
        !parsed.password
      ) {
        return { safe: true, type: 'external', href: trimmed };
      }
    } catch {
      return { safe: false, type: 'invalid', href: '' };
    }
  }

  return { safe: false, type: 'invalid', href: '' };
};

const NavItemLink = ({ to, openInNewTab = false, className, children, onClick }) => {
  const resolved = sanitizeNavUrl(to);

  if (!resolved.safe) {
    return (
      <span className={className} onClick={onClick}>
        {children}
      </span>
    );
  }

  if (openInNewTab) {
    return (
      <a
        href={resolved.href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        onClick={onClick}
      >
        {children}
      </a>
    );
  }

  if (resolved.type === 'external' || resolved.type === 'anchor') {
    return (
      <a
        href={resolved.href}
        rel={resolved.type === 'external' ? 'noopener noreferrer' : undefined}
        className={className}
        onClick={onClick}
      >
        {children}
      </a>
    );
  }

  return (
    <Link to={resolved.href} className={className} onClick={onClick}>
      {children}
    </Link>
  );
};

export default NavItemLink;
