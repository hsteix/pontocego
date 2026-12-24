{safeActiveTab === 'sazonalidade' && (
                <Suspense fallback={<TabLoadingFallback />}>
                  <SeasonalityChart
                    months={activeScopeSummary.months}
                    heatmapRows={heatmapRows}
                    scopeTitle={scopeTitle}
                    scopeCode={level === 'BR' ? selectedUfOnBr || 'BR' : activeUfCode || 'BR'}
                    isMunicipalScope={level !== 'BR' && Boolean(focusedMunCode)}
                    periodLabel={periodLabel}
                    filtersSummary={filtersSummary}
                    fillHeight
                  />
                </Suspense>
              )}