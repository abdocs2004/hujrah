import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { universitiesApi } from '../services/endpoints';
import type { University } from '../types';

const UniversitiesContext = createContext<University[]>([]);

export const UniversitiesProvider = ({ children }: { children: ReactNode }) => {
  const [items, setItems] = useState<University[]>([]);
  useEffect(() => {
    let active = true;
    universitiesApi.list().then((data) => { if (active) setItems(data); }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  return <UniversitiesContext.Provider value={items}>{children}</UniversitiesContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useUniversities = () => useContext(UniversitiesContext);
