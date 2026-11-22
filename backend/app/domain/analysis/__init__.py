"""Ядро аналізу сумісності (Епік 3). Чисті функції без БД, сервісів і HTTP (Епік 3 §6.2).

Сигнатуру вхідної точки зафіксовано в 3.1, щоб тести 3.2 писалися до реалізації.
Реалізацію додають частини 3.3 (`calendarOverlaps`), 3.4 (категоризація) і 3.5 (П-1, неминучість, таймаут).
"""

from app.domain.analysis.model import AnalysisResult, AnalysisSnapshot, Deadline
from app.schemas.analysis import AnalysisScopeKind

__all__ = ["AnalysisResult", "AnalysisSnapshot", "Deadline", "analyze"]


def analyze(snapshot: AnalysisSnapshot, scope: AnalysisScopeKind, deadline: Deadline) -> AnalysisResult:
    raise NotImplementedError("Ядро аналізу реалізують частини 3.3–3.5 Епіку 3 (docs/epics/03-analysis.md §2).")
