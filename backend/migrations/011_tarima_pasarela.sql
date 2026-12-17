-- Tarimas con pasarela: una pasarela que sale del frente de la tarima hacia el centro de la cancha y,
-- opcionalmente, una isla (escenario B) al final. Todo en metros; 0 = sin pasarela / sin isla.
ALTER TABLE dbo.EventoEscenario ADD
  PasarelaLargo FLOAT NOT NULL CONSTRAINT DF_EvtEsc_pl DEFAULT 0 CONSTRAINT CK_EvtEsc_pl CHECK (PasarelaLargo BETWEEN 0 AND 80),
  PasarelaAncho FLOAT NOT NULL CONSTRAINT DF_EvtEsc_pa DEFAULT 0 CONSTRAINT CK_EvtEsc_pa CHECK (PasarelaAncho BETWEEN 0 AND 20),
  IslaAncho     FLOAT NOT NULL CONSTRAINT DF_EvtEsc_ia DEFAULT 0 CONSTRAINT CK_EvtEsc_ia CHECK (IslaAncho BETWEEN 0 AND 40),
  IslaFondo     FLOAT NOT NULL CONSTRAINT DF_EvtEsc_if DEFAULT 0 CONSTRAINT CK_EvtEsc_if CHECK (IslaFondo BETWEEN 0 AND 40);
GO
