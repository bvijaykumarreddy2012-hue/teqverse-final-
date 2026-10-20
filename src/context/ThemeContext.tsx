import React, { createContext, useContext, useEffect, useState } from 'react';

export type Theme = 'dark' | 'light';

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'dark',
  toggleTheme: () => {},
  setTheme: () => {}
});

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<Theme>(() => {
    try {
      const saved = localStorage.getItem('teqverse_theme');
      if (saved === 'light' || saved === 'dark') {
        return saved;
      }
    } catch {
      // fallback
    }
    return 'dark'; // Default enterprise dark
  });

  const setTheme = (newTheme: Theme) => {
    setThemeState(newTheme);
    try {
      localStorage.setItem('teqverse_theme', newTheme);
    } catch {
      // ignore
    }
  };

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
  };

  // Synchronize 'light' and 'dark' classes on both document.body and document.documentElement
  useEffect(() => {
    const body = document.body;
    const root = document.documentElement;

    if (theme === 'light') {
      // Add 'light' class to body and html
      body.classList.remove('dark', 'dark-theme');
      body.classList.add('light', 'light-theme');
      root.classList.remove('dark', 'dark-theme');
      root.classList.add('light', 'light-theme');
      body.setAttribute('data-theme', 'light');
    } else {
      // Add 'dark' class to body and html
      body.classList.remove('light', 'light-theme');
      body.classList.add('dark', 'dark-theme');
      root.classList.remove('light', 'light-theme');
      root.classList.add('dark', 'dark-theme');
      body.setAttribute('data-theme', 'dark');
    }
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
