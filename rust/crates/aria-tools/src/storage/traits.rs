//! MemoryBackend trait for all storage backends.

use openjarvis_core::{AriaError, RetrievalResult};
use serde_json::Value;

pub trait MemoryBackend: Send + Sync {
    fn backend_id(&self) -> &str;
    fn store(
        &self,
        content: &str,
        source: &str,
        metadata: Option<&Value>,
    ) -> Result<String, AriaError>;
    fn retrieve(
        &self,
        query: &str,
        top_k: usize,
    ) -> Result<Vec<RetrievalResult>, AriaError>;
    fn delete(&self, doc_id: &str) -> Result<bool, AriaError>;
    fn clear(&self) -> Result<(), AriaError>;
    fn count(&self) -> Result<usize, AriaError>;
}
