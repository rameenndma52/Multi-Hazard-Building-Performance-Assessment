wipe
model basic -ndm 1 -ndf 1
node 1 0.0
fix 1 1
set g 9.8
timeSeries Path 101 -filePath tabasfn.txt -dt 0.02 -factor $g
pattern UniformExcitation 2 1 -accel 101
puts "EXCITATION_PROBE_OK"
