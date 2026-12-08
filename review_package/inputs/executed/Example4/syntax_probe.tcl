wipe
model basic -ndm 1 -ndf 1
node 1 0.0
fix 1 1
timeSeries Path 100 -time {0.0 2.0 100000.0} -values {0.0 1.0 1.0}
pattern Plain 1 100 {
    load 1 1.0
}
puts "SYNTAX_PROBE_OK"
