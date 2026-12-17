-- Biblioteca de tarimas: cada evento elige un modelo 3D de escenario (el visor lo dibuja con las medidas del organizador).
ALTER TABLE dbo.EventoEscenario ADD TarimaModelo NVARCHAR(20) NOT NULL
  CONSTRAINT DF_EvtEsc_modelo DEFAULT 'FESTIVAL'
  CONSTRAINT CK_EvtEsc_modelo CHECK (TarimaModelo IN ('FESTIVAL','ARCO','PLATAFORMA'));
GO
