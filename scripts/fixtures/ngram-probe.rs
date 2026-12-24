// Append only in the temporary archive. Expose the actual private data, not a reimplementation.
impl NGramIndex {
    pub fn fixture_coefficients(&self) -> (&[u64], &[u64]) {
        (&self.a, &self.b)
    }

    pub fn fixture_shingles(&self, text: &str) -> (Vec<u64>, Vec<u64>) {
        let shingles = Self::tokenize(text);
        let signature = if shingles.is_empty() {
            vec![]
        } else {
            self.minhash(&shingles)
        };
        (shingles, signature)
    }
}
